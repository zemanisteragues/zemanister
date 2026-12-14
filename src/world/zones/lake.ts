/**
 * CRATER LAKE: the swimming place, run like a proper pool on the moon.
 *
 *   straight on    the entrance arch, then the START PIER: a walled deck out over the water with
 *                  a launch lip and the timing board; three roped lanes run 25 m from its wall
 *                  to the turn boom, under a pennant line with the distance boards
 *   beyond         the float in the middle of the lake, reached only by swimming, and its duck:
 *                  a rubber one, which bounces back a rover that keeps driving at it
 *   left           the diving ramp, launching into the deep middle alongside the lanes; a board
 *                  on the arch and a trail of chevrons point to its start
 *   right          the changing hut; across the water the diving tower (the landmark), with the
 *                  owner's swimming card on its foot
 *
 * Positions are in the lake frame of lake/frame.ts: origin in the middle of the basin, z towards
 * the arrival beach, x to the visitor's right.
 *
 * THE SPRINT (activity "lake.sprint"): held on the start pad through the countdown, dive, swim
 * to the turn boom (a split), swim back and touch the start wall. Everything is judged from the
 * rover's position alone, so it works the same afloat or on the lake bed, and nothing at the
 * turn is solid.
 *
 * THE LONG DIVE (activity "lake.dive"): a standing start in front of the diving ramp, flat out
 * over the lip, and the score is how far from the lip the rover hits the water.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { PALETTE } from '../../config';
import { formatResult } from '../../core/activities';
import { carveBreakable } from '../breakage';
import { makeTextMaterial, makeTextPanel } from '../text';
import { createPropSet, makeBall, makeFlag, makeGateway, makeHabitat, makeRamp } from '../props';
import type { ActivityDef, AudioSystem, BreakableHandle, CardData, GameContext, Interactable, RoverSystem, SfxName, System, WaterSystem } from '../../types';
import { makeBoard, type BoardBest, type BoardView } from './lake/board';
import { BANNER, BOARD, GANTRY_TOP, PANEL, SIGN, TOWER_TOP, TRAIL, buildLake } from './lake/build';
import { makeBuoys } from './lake/buoys';
import { makeDecals } from './lake/decals';
import {
  ARCH_Z,
  BASIN,
  COURSE,
  DIVE,
  HEADING,
  ISLAND,
  LANES,
  LANE_HALF,
  LANE_WIDTH,
  ORIGIN_X,
  ORIGIN_Z,
  PIER,
  TOWER,
  TURN_REACH,
  WATER_LEVEL,
  ZONE,
  facing,
  localX,
  localZ,
  spot,
  worldX,
  worldZ,
} from './lake/frame';
import { FloatToys } from './lake/toys';

const SPRINT_ID = 'lake.sprint';
const DIVE_ID = 'lake.dive';
/**
 * Gold, silver, bronze, in seconds. Measured with held keys from the start pad: 10.7 to 10.9 s
 * with boost down the deck and out of the turn, 12.9 to 13.3 s for a clean swim without boost,
 * 14.4 to 14.6 s for forward held all the way and a late, wide turn. So gold takes boost, silver
 * a tidy turn, and bronze leaves room for a first try that runs onto the float and is bounced
 * back off it.
 */
const SPRINT_MEDALS = [11.5, 13.5, 22] as const;

/**
 * Gold, silver, bronze, in metres from the lip to the splash. Measured with held keys from the
 * standing start (the run-up is short, so the lip comes at 12 to 15 m/s): 15.7 m without boost,
 * 19.9 to 20.2 m with boost on the ramp only, 21.5 m with boost held all the way. So gold takes
 * boost from the first metre.
 */
const DIVE_MEDALS = [20.5, 17, 12] as const;
/** A dive must be under way this soon after the start, and wet this soon after the lip, seconds. */
const DIVE_RUN_SECONDS = 15;
const DIVE_AIR_SECONDS = 8;
/** How long the dive marks stay lit after a dive. */
const MARK_SECONDS = 8;
/** How long after a result the next go stays one key away, and how far from where the run ended. */
const RETRY_SECONDS = 12;
const RETRY_RANGE = 15;

/** Half the length of the rover: its nose reaches a line this long before its middle does. */
const NOSE = 1.3;
/** Height of the rover's middle above the bottom of its tyres. */
const RIDE_HEIGHT = 0.86;
/** The wall counts as touched with the nose this close to it. */
const TOUCH = 0.6;
/** A run with no movement for this long is called off, as is one that drags on for ever. */
const IDLE_SECONDS = 20;
const RUN_SECONDS = 150;
/** Pushing forward and going nowhere for this long, the swimmer is told how to get clear. */
const STALL_SECONDS = 1.5;
/**
 * The duck is rubber. A rover that keeps driving at it from this close to its middle, for this
 * long, is bounced back at this speed (m/s): five metres or so, off the float and afloat again,
 * where forward and steering turn it away (on its wheels, nose-on to something, they cannot; at
 * 6.5 m/s it stayed on the skirt and steering with boost held came straight back to the duck).
 * The float lies straight ahead of anyone who misses the turn in the middle lane.
 */
const DUCK = { reach: 3.1, press: 0.6, bounce: 8 } as const;
/** How far under the surface the bottom of a floating ball rides, in radii: where the water system holds loose bodies. */
const FLOAT_DRAUGHT = 1.2;
/** How long the finished time stays up on the board. */
const RESULT_SECONDS = 7;

const GREEN = PALETTE.turf;

/**
 * An upright many-sided prism between two heights, as a collision shape: a pole that falls over
 * comes to rest on one of its flats (a true cylinder rocks on its side for ever).
 */
function prism(R: typeof RAPIER, radius: number, y0: number, y1: number, sides: number): RAPIER.ColliderDesc {
  const points = new Float32Array(sides * 6);
  for (let i = 0; i < sides; i++) {
    const a = ((i + 0.5) / sides) * Math.PI * 2;
    points.set([Math.sin(a) * radius, y0, Math.cos(a) * radius, Math.sin(a) * radius, y1, Math.cos(a) * radius], i * 6);
  }
  return R.ColliderDesc.convexHull(points) ?? R.ColliderDesc.cuboid(radius * 0.7, (y1 - y0) / 2, radius * 0.7).setTranslation(0, (y0 + y1) / 2, 0);
}

type Phase = 'idle' | 'countdown' | 'out' | 'back';
type DivePhase = 'idle' | 'countdown' | 'run' | 'air';

export function createLakeZone(ctx: GameContext): System {
  const detail = ctx.quality.settings.detail;
  const still = ctx.reducedMotion;
  const color = ZONE.color;
  const events = ctx.events;
  const activities = ctx.activities;

  const props = createPropSet(ctx, 'lake');
  const water = ctx.water as WaterSystem | undefined;
  const play = (name: SfxName, opts?: { volume?: number; rate?: number }): void => {
    // The audio system is installed after the zones, and may have failed to start.
    (ctx.audio as AudioSystem | undefined)?.play(name, opts);
  };

  // The basin is dug by the terrain (see BASINS); this place owns the water in it.
  const lake = water?.add({ id: 'lake', x: ORIGIN_X, z: ORIGIN_Z, radius: BASIN.radius, level: WATER_LEVEL, color });

  /* ------------------------------------------------------------ structures */

  const built = buildLake(detail);
  // The frame's origin is on the lake bed: lift the group back to the level of the zone.
  props.place(built.object, { x: ORIGIN_X, z: ORIGIN_Z, y: -ctx.terrain.heightAt(ORIGIN_X, ORIGIN_Z), heading: HEADING });
  const frame = built.object;

  // The shore lamps are street furniture: rammed, each snaps off its foot and falls. They are
  // drawn in the merged meshes, so each is cut out of those when it breaks; their colliders are
  // made here, one pair per lamp, for the breakables service to switch off and on.
  const lampColliders: RAPIER.Collider[] = [];
  const lampBreaks: BreakableHandle[] = [];
  frame.updateWorldMatrix(true, false);
  const frameTurn = frame.getWorldQuaternion(new THREE.Quaternion());
  for (const lamp of built.shoreLamps) {
    const x = worldX(lamp.x, lamp.z);
    const z = worldZ(lamp.x, lamp.z);
    const y = frame.position.y;
    // What falls is everything above the foot; its shapes are measured from its middle.
    const cut = y + lamp.foot + 0.01;
    const top = y + lamp.height + 0.2;
    const middle = (cut + top) / 2;
    const pair = [
      ctx.physics.addStatic(ctx.rapier.ColliderDesc.cylinder(lamp.height / 2, 0.12), { position: { x, y: y + lamp.height / 2, z }, friction: 0.8 }),
      ctx.physics.addStatic(ctx.rapier.ColliderDesc.cuboid(0.23, 0.12, 0.23), { position: { x, y: y + 0.12, z }, rotation: frameTurn, friction: 0.8 }),
    ];
    lampColliders.push(...pair);
    lampBreaks.push(
      carveBreakable(ctx, {
        kind: 'post',
        lit: true,
        meshes: [built.body, built.fixed],
        // Wide enough for the hood whichever way the frame is turned; nothing else stands this close.
        region: { x, z, halfX: 0.5, halfZ: 0.5, y0: y - 0.05, y1: top },
        stumpTop: cut,
        colliders: pair,
        radius: 0.45,
        height: lamp.height,
        // The shaft, and the hood that keeps the fallen head off the ground.
        shapes: () => [
          prism(ctx.rapier, 0.09, cut + 0.1 - middle, y + lamp.height - 0.45 - middle, 6),
          prism(ctx.rapier, 0.4, y + lamp.height - 0.42 - middle, y + lamp.height + 0.06 - middle, 8),
        ],
      }),
    );
  }
  /** A run starts with every lamp standing: nothing lies across a start mark or a run-up. */
  const standLamps = (): void => {
    for (const handle of lampBreaks) handle.restore();
  };

  const buoys = makeBuoys(detail);
  frame.add(buoys.object);

  props.place(makeGateway({ label: ZONE.name, sublabel: ZONE.subtitle, color, span: 12, height: 6 }), spot(0, ARCH_Z));
  props.place(makeRamp({ width: DIVE.width, length: DIVE.foot - DIVE.lip, height: DIVE.height, color }), spot(DIVE.x, (DIVE.foot + DIVE.lip) / 2));
  props.place(makeHabitat({ length: 6, radius: 1.7, windows: 2, color, label: 'SWIM CLUB' }), spot(19, 29.5, Math.PI / 2));

  // Lifeguard flags on the gantry posts, and the owner's on the tower.
  const postX = PIER.half + PIER.wall / 2;
  props.place(makeFlag({ height: 3, color: PALETTE.accent3 }), spot(postX, BOARD.z, 0, { y: GANTRY_TOP }), { collide: false });
  props.place(makeFlag({ height: 3, color: PALETTE.accent3 }), spot(-postX, BOARD.z, 0, { y: GANTRY_TOP }), { collide: false });
  props.place(makeFlag({ height: 2.8, color: PALETTE.hull, label: ctx.content.owner.initials }), spot(TOWER.x, TOWER.z, Math.PI, { y: TOWER_TOP + 0.36 }), { collide: false });

  /* --------------------------------------------------------------- lettering */

  const decals = makeDecals();
  const lipMiddle = (PIER.lipFoot + PIER.front + 0.2) / 2;
  for (let i = 0; i < LANES; i++) {
    decals.flat(String(i + 1), {
      x: -LANE_HALF + (i + 0.5) * LANE_WIDTH,
      z: lipMiddle,
      y: PIER.deck + PIER.lipHeight / 2,
      heading: 0,
      length: 1.15,
      squeeze: 0.8,
      rise: PIER.lipHeight * (1.92 / (PIER.lipFoot - PIER.front - 0.2)),
      color: PALETTE.trim,
    });
  }
  decals.flat('DIVE', { x: DIVE.x, z: DIVE.foot + 4.3, heading: 0, length: 0.8, color: PALETTE.trim });
  // The same word over the first chevron of the trail, read on arrival.
  decals.flat('DIVE', { x: TRAIL.x, z: TRAIL.z - 1.9, heading: 0, length: 1.1, color: PALETTE.trim });
  const distance = `${COURSE} M`;
  for (const side of [-1, 1]) {
    decals.upright(distance, { x: side * BANNER.board, y: BANNER.y, z: BANNER.z + 0.04, facing: Math.PI, height: 0.56, color: PALETTE.hull });
    decals.upright(distance, { x: side * BANNER.board, y: BANNER.y, z: BANNER.z - 0.04, facing: 0, height: 0.56, color: PALETTE.hull });
  }
  decals.upright('FINISH', { x: 0, y: BOARD.y + 0.14, z: BOARD.z - BOARD.depth / 2 - 0.03, facing: 0, height: 0.5, color: PALETTE.trim });
  // The pointer to the dive, on both faces of its board.
  for (const face of [1, -1]) {
    decals.upright('DIVE', {
      x: SIGN.x - Math.cos(SIGN.yaw) * SIGN.text + face * Math.sin(SIGN.yaw) * 0.05,
      y: SIGN.y,
      z: SIGN.z + Math.sin(SIGN.yaw) * SIGN.text + face * Math.cos(SIGN.yaw) * 0.05,
      facing: face === 1 ? SIGN.yaw + Math.PI : SIGN.yaw,
      height: 0.56,
      color: PALETTE.hull,
    });
  }
  decals.build(frame);

  /* ------------------------------------------------- activities and the board */

  const sprint: ActivityDef = { id: SPRINT_ID, zone: 'lake', title: '50 m sprint', kind: 'time', medals: SPRINT_MEDALS };
  const dive: ActivityDef = { id: DIVE_ID, zone: 'lake', title: 'Long dive', kind: 'score', unit: 'm', decimals: 1, medals: DIVE_MEDALS };
  activities.register(sprint);
  activities.register(dive);

  const board = makeBoard(ZONE.name, color);
  const screenGeometry = new THREE.PlaneGeometry(BOARD.width, BOARD.height);
  const screenMaterial = makeTextMaterial(board.texture, { transparent: false, decal: true });
  const screen = new THREE.Mesh(screenGeometry, screenMaterial);
  screen.position.set(0, BOARD.y, BOARD.z + BOARD.depth / 2 + 0.012);
  frame.add(screen);

  /** The best of each activity as the board shows it: refreshed when a record changes. */
  const bests: [BoardBest, BoardBest] = [
    { label: 'Best swim', value: null, medal: null },
    { label: 'Best dive', value: null, medal: null },
  ];
  const refreshBests = (): void => {
    [sprint, dive].forEach((def, i) => {
      const record = activities.record(def.id);
      bests[i].value = record.best === null ? null : formatResult(def, record.best);
      bests[i].medal = record.medal;
    });
  };
  refreshBests();

  /* ------------------------------------------------------------ the sprint */

  const sprintCard: CardData = {
    kicker: `${ZONE.name} · ${ZONE.subtitle}`,
    title: sprint.title,
    body: `Dive in and swim to the orange boom at ${COURSE} m. Turn there, race back and touch the wall under the board.`,
    facts: [
      { label: 'Your best', value: '–' },
      { label: 'Gold', value: formatResult(sprint, SPRINT_MEDALS[0]) },
      { label: 'Runs', value: '0' },
    ],
    accent: color,
  };
  const refreshCard = (): void => {
    const record = activities.record(SPRINT_ID);
    const facts = sprintCard.facts;
    if (!facts) return;
    facts[0].value = record.best === null ? '–' : record.medal ? `${formatResult(sprint, record.best)} · ${record.medal}` : formatResult(sprint, record.best);
    facts[2].value = String(record.plays);
  };
  refreshCard();

  let phase: Phase = 'idle';
  let divePhase: DivePhase = 'idle';
  let holding = false;
  let count = 3;
  /** How far the dive in the air has flown, metres. */
  let diveReach = 0;
  /** The last finished run of either activity, shown on the board for a while. */
  let result: { title: string; text: string; note: string; seconds: number; dived: boolean } | null = null;
  /** Time of the turn in the run that holds the record, for the split's delta. */
  let bestSplit: number | null = null;
  let split = 0;
  let idle = 0;
  let anchorX = 0;
  let anchorZ = 0;
  let warned = false;
  /** Seconds the swimmer has pushed forward without moving, and whether they have been told what to do. */
  let stall = 0;
  let coached = false;

  const view: BoardView = { title: sprint.title, headline: '', tone: PALETTE.uiInk, note: '', bests };
  const showBoard = (): void => {
    const run = activities.current;
    view.title = divePhase !== 'idle' ? dive.title : sprint.title;
    if (phase === 'countdown' || divePhase === 'countdown') {
      view.headline = String(count);
      view.note = divePhase === 'countdown' ? 'flat out on go' : 'take your marks';
      view.tone = count > 1 ? PALETTE.danger : PALETTE.accent3;
    } else if (divePhase !== 'idle') {
      view.headline = divePhase === 'air' ? formatResult(dive, diveReach) : 'GO';
      view.note = divePhase === 'air' ? 'flying' : 'up the ramp';
      view.tone = GREEN;
    } else if (phase !== 'idle' && run) {
      view.headline = run.time.toFixed(1);
      view.note = phase === 'out' ? `swim to ${COURSE} m` : 'back to the wall';
      view.tone = GREEN;
    } else if (result) {
      view.title = result.title;
      view.headline = result.text;
      view.note = result.note;
      view.tone = PALETTE.accent3;
    } else {
      view.headline = bests[0].value ?? 'READY';
      view.note = bests[0].value ? 'time to beat' : 'drive onto the pad';
      view.tone = PALETTE.uiInk;
    }
    board.show(view);
  };

  /** Lights and floats for the state of the race: yellow is where to go next. */
  const showLights = (): void => {
    if (phase === 'countdown') {
      built.startLight.set(count > 1 ? PALETTE.danger : PALETTE.accent3, 2);
      built.turnLight.set(color, 1.2);
      built.wallLight.set(color, 1);
      buoys.setBoom(PALETTE.accent);
    } else if (phase === 'out') {
      built.startLight.set(GREEN, 2);
      built.turnLight.set(PALETTE.accent3, 2.4);
      built.wallLight.set(color, 1);
      buoys.setBoom(PALETTE.accent3);
    } else if (phase === 'back') {
      built.startLight.set(GREEN, 2);
      built.turnLight.set(GREEN, 2);
      built.wallLight.set(PALETTE.accent3, 2.4);
      buoys.setBoom(GREEN);
    } else {
      // Green for a while after a swim. A dive's result is on the board only: these are the sprint's lights.
      const swum = result !== null && !result.dived;
      built.startLight.set(swum ? GREEN : color, swum ? 2 : 1.4);
      built.turnLight.set(color, 1.4);
      built.wallLight.set(swum ? GREEN : color, swum ? 2 : 1.1);
      buoys.setBoom(PALETTE.accent);
    }
  };

  const release = (): void => {
    if (!holding) return;
    holding = false;
    (ctx.rover as RoverSystem | undefined)?.setHeld(false);
  };

  /**
   * The water under the start wall, one trigger per lane, where a run ends: a retry is one key
   * away. No pads for these. They are withdrawn during a run, or the card would flash up as the
   * swimmer dives in.
   */
  const againItems: Interactable[] = [];
  let againOffered = false;
  const offerAgain = (on: boolean): void => {
    if (on === againOffered) return;
    againOffered = on;
    for (const item of againItems) {
      if (on) ctx.interactions.add(item);
      else ctx.interactions.remove(item.id);
    }
  };

  /**
   * A run can end away from where it starts: a dive out in the lake, a swim at the wall outside
   * the lanes. For a while afterwards the next go is one key away: a trigger with no place of
   * its own, which rides with the rover. It stands back for whatever else the rover is at
   * (`yields`), and is withdrawn once the rover has left the spot where the run ended.
   */
  const makeRetry = (id: string, prompt: string, card: CardData, onFocus: () => void, onActivate: () => void) => {
    const item: Interactable = { id, position: new THREE.Vector3(), radius: 4, prompt, card, yields: true, onFocus, onActivate };
    const origin = new THREE.Vector3();
    let left = 0;
    const set = (seconds: number): void => {
      const on = seconds > 0;
      if (on !== left > 0) {
        if (on) ctx.interactions.add(item);
        else ctx.interactions.remove(id);
      }
      left = Math.max(0, seconds);
    };
    return {
      /** Offer it from where the rover is now. */
      offer(rover: RoverSystem | undefined): void {
        if (!rover) return;
        origin.copy(rover.position);
        item.position.copy(origin);
        set(RETRY_SECONDS);
      },
      withdraw(): void {
        set(0);
      },
      update(dt: number, rover: RoverSystem | undefined): void {
        if (left <= 0) return;
        if (rover) item.position.copy(rover.position);
        set(item.position.distanceToSquared(origin) > RETRY_RANGE * RETRY_RANGE ? 0 : left - dt);
      },
    };
  };
  const swimRetry = makeRetry('lake-sprint-retry', 'Swim it again', sprintCard, () => refreshCard(), () => startRun());

  /** Back to free play, whatever state the race was in. */
  const endRun = (): void => {
    release();
    offerAgain(true);
    islandPad.setListed(true);
    phase = 'idle';
    showLights();
    showBoard();
  };

  const inLanes = (x: number, z: number): boolean => {
    const lx = localX(x, z);
    const lz = localZ(x, z);
    return Math.abs(lx) < LANE_HALF + 1 && lz < PIER.front + 1 && lz > PIER.front - COURSE - 2;
  };

  const padX = worldX(0, PIER.pad);
  const padZ = worldZ(0, PIER.pad);
  const startRun = (): void => {
    const rover = ctx.rover as RoverSystem | undefined;
    if (!rover) return;
    // A second press while the lights count down changes nothing; one during a run starts over.
    if (phase === 'countdown') return;
    standLamps();
    // Onto the middle of the pad, square to the lanes, from the deck or from the water under
    // the wall: every run starts from the same mark.
    rover.teleport(padX, padZ, HEADING, PIER.deck);
    rover.refillBoost();
    activities.start(SPRINT_ID, { countdown: 3 });
    // After the start: replacing a run in progress ends that one first, which offers them again.
    offerAgain(false);
    withdrawRetries();
    // The duck's card has no business over a race: a swimmer who overshoots the turn lands beside it.
    islandPad.setListed(false);
    phase = 'countdown';
    count = 3;
    result = null;
    warned = false;
    coached = false;
    stall = 0;
    holding = true;
    rover.setHeld(true);
    toys.clear(inLanes);
    play('whistle', { volume: 0.5 });
    activities.setStatus('Take your marks');
    showLights();
    showBoard();
  };

  const startPad = props.beacon(
    {
      id: 'lake-sprint',
      position: new THREE.Vector3(padX, PIER.deck, padZ),
      radius: 3.2,
      prompt: 'Start the sprint',
      card: sprintCard,
      onFocus: refreshCard,
      onActivate: startRun,
    },
    { color, radius: 1.9 },
  );
  startPad.object.position.y = PIER.deck;
  for (let i = 0; i < LANES; i++) {
    const x = -LANE_HALF + (i + 0.5) * LANE_WIDTH;
    againItems.push({
      id: `lake-sprint-again-${i + 1}`,
      position: new THREE.Vector3(worldX(x, PIER.front - 2.3), WATER_LEVEL, worldZ(x, PIER.front - 2.3)),
      radius: 2.7,
      prompt: 'Swim it again',
      card: sprintCard,
      onFocus: refreshCard,
      onActivate: startRun,
    });
  }
  offerAgain(true);

  /* ---------------------------------------------------------- the long dive */

  const diveCard: CardData = {
    kicker: `${ZONE.name} · ${ZONE.subtitle}`,
    title: dive.title,
    body: 'Drive flat out up the ramp and fly. Your score is how far from the lip you splash down.',
    facts: [
      { label: 'Your best', value: '–' },
      { label: 'Gold', value: formatResult(dive, DIVE_MEDALS[0]) },
      { label: 'Dives', value: '0' },
    ],
    accent: color,
  };
  const refreshDiveCard = (): void => {
    const record = activities.record(DIVE_ID);
    const facts = diveCard.facts;
    if (!facts) return;
    facts[0].value = record.best === null ? '–' : record.medal ? `${formatResult(dive, record.best)} · ${record.medal}` : formatResult(dive, record.best);
    facts[2].value = String(record.plays);
  };
  refreshDiveCard();
  const diveRetry = makeRetry('lake-dive-again', 'Dive again', diveCard, () => refreshDiveCard(), () => startDive());
  const withdrawRetries = (): void => {
    swimRetry.withdraw();
    diveRetry.withdraw();
  };

  let diveClock = 0;
  /** Seconds the dive marks stay lit for. */
  let marksLit = 0;

  /**
   * A second way to start, at the foot of the ramp: whoever drives up to the ramp is offered the
   * dive. No pad for it. Withdrawn during a dive, or the card would flash up on the run-up.
   */
  const footItem: Interactable = {
    id: 'lake-dive-ramp',
    position: new THREE.Vector3(worldX(DIVE.x, DIVE.foot + 0.6), 0, worldZ(DIVE.x, DIVE.foot + 0.6)),
    radius: 3,
    prompt: 'Start the long dive',
    card: diveCard,
    onFocus: () => refreshDiveCard(),
    onActivate: () => startDive(),
  };
  let footOffered = false;
  const offerFoot = (on: boolean): void => {
    if (on === footOffered) return;
    footOffered = on;
    if (on) ctx.interactions.add(footItem);
    else ctx.interactions.remove(footItem.id);
  };

  const endDive = (): void => {
    release();
    offerFoot(true);
    divePhase = 'idle';
    showBoard();
  };

  const divePadX = worldX(DIVE.x, DIVE.pad);
  const divePadZ = worldZ(DIVE.x, DIVE.pad);
  const startDive = (): void => {
    const rover = ctx.rover as RoverSystem | undefined;
    if (!rover || divePhase === 'countdown') return;
    standLamps();
    // Lined up with the ramp, so a coarse thumb stick only has to push forward.
    rover.teleport(divePadX, divePadZ, HEADING);
    rover.refillBoost();
    activities.start(DIVE_ID, { countdown: 3 });
    offerFoot(false);
    withdrawRetries();
    divePhase = 'countdown';
    count = 3;
    result = null;
    holding = true;
    rover.setHeld(true);
    marksLit = 0;
    buoys.setMarks(0);
    play('whistle', { volume: 0.5 });
    activities.setStatus('Flat out up the ramp on go');
    showLights();
    showBoard();
  };

  /** Watch a dive: over the lip, through the air, and where the wheels first get wet. */
  const stepDive = (dt: number, rover: RoverSystem): void => {
    const p = rover.position;
    const x = localX(p.x, p.z) - DIVE.x;
    // Distance beyond the lip, along the ramp.
    const beyond = DIVE.lip - localZ(p.x, p.z);
    diveClock += dt;

    if (divePhase === 'run') {
      if (beyond > 0) {
        // Over the lip counts from the deck of the ramp, not from the ground beside it.
        if (Math.abs(x) <= DIVE.width / 2 + 0.4 && p.y > DIVE.height) {
          divePhase = 'air';
          diveClock = 0;
          diveReach = 0;
          activities.setStatus('Flying…');
        } else if (beyond > 1.5) {
          activities.cancel('Missed the ramp');
        }
      } else if (diveClock > DIVE_RUN_SECONDS) {
        activities.cancel('No dive: the run was stopped');
      }
      return;
    }

    diveReach = Math.round(Math.hypot(x, beyond) * 10) / 10;
    activities.setScore(diveReach);
    const level = water ? water.levelAt(p.x, p.z) : -Infinity;
    if (p.y - RIDE_HEIGHT < level) {
      activities.finish(diveReach);
    } else if ((rover.grounded && diveClock > 0.4) || diveClock > DIVE_AIR_SECONDS) {
      activities.cancel('Too short: no splash');
    }
  };

  props.beacon(
    {
      id: 'lake-dive',
      position: new THREE.Vector3(divePadX, 0, divePadZ),
      radius: 3,
      prompt: 'Start the long dive',
      card: diveCard,
      onFocus: refreshDiveCard,
      onActivate: startDive,
    },
    { color, radius: 1.7 },
  );
  offerFoot(true);

  /* --------------------------------------------------------- the tower card */

  const swim = ctx.content.experience.find((item) => /swim/i.test(`${item.title} ${item.org} ${item.note}`));
  const towerCard: CardData = swim
    ? { kicker: `${swim.period} · ${swim.org}`, title: swim.title, body: swim.note, accent: color }
    : {
        kicker: `${ZONE.name} · ${ZONE.subtitle}`,
        title: 'Welcome to the lake',
        body: 'Dive in off the pier, race the lanes, or paddle out to the float in the middle.',
        accent: color,
      };
  const towerYaw = facing(TOWER.x, TOWER.z, 0, 0);
  // The side of the tower that looks at the arrival beach (its own -x).
  const panelX = -Math.cos(towerYaw);
  const panelZ = Math.sin(towerYaw);
  const panel = props.add(makeTextPanel(towerCard, { width: PANEL.width, height: PANEL.height, accent: color }), frame);
  panel.object.position.set(TOWER.x + panelX * PANEL.offset, PANEL.y, TOWER.z + panelZ * PANEL.offset);
  panel.object.rotation.y = Math.atan2(-panelX, -panelZ);

  const towerPad = { x: 29.5, z: 2.6 };
  const lakeRecord = { label: 'Lake record', value: '–' };
  props.beacon(
    {
      id: 'lake-swimmer',
      position: new THREE.Vector3(worldX(towerPad.x, towerPad.z), 0, worldZ(towerPad.x, towerPad.z)),
      radius: 3.4,
      prompt: 'Read the full story',
      card: { ...towerCard, facts: [lakeRecord] },
      onFocus: () => {
        lakeRecord.value = bests[0].value ?? 'not set yet';
      },
      onActivate: () => events.emit('ui:page'),
    },
    { color, radius: 1.7 },
  );

  /* --------------------------------------------------------------- the float */

  let squeeze = Infinity;
  const duckX = worldX(ISLAND.x, ISLAND.z);
  const duckZ = worldZ(ISLAND.x, ISLAND.z);
  /** Seconds the rover has been driving at the duck without moving. */
  let pressed = 0;
  const impulse = { x: 0, y: 0, z: 0 };
  const bounceOffDuck = (dt: number, rover: RoverSystem): void => {
    const dx = rover.position.x - duckX;
    const dz = rover.position.z - duckZ;
    const gap = Math.hypot(dx, dz);
    // On the deck beside the duck and facing it, throttle open and going nowhere.
    const pushing =
      gap < DUCK.reach &&
      gap > 0.5 &&
      rover.forward.x * dx + rover.forward.z * dz < -0.5 * gap &&
      rover.grounded &&
      !rover.held &&
      ctx.input.state.throttle > 0.3 &&
      Math.abs(rover.speed) < 0.4;
    pressed = pushing ? pressed + dt : 0;
    if (pressed < DUCK.press) return;
    pressed = 0;
    squeeze = 0;
    const kick = (rover.body.mass() * DUCK.bounce) / gap;
    impulse.x = dx * kick;
    impulse.z = dz * kick;
    rover.body.applyImpulse(impulse, true);
    (ctx.audio as AudioSystem | undefined)?.tone(19, { voice: 'pluck', duration: 0.16, volume: 0.6 });
  };
  const islandPad = props.beacon(
    {
      id: 'lake-duck',
      position: new THREE.Vector3(worldX(ISLAND.x, ISLAND.z), ISLAND.top, worldZ(ISLAND.x, ISLAND.z)),
      radius: 3.3,
      prompt: 'Squeeze the duck',
      card: {
        kicker: 'The float · swimmers only',
        title: 'The lifeguard’s duck',
        body: 'You swam all the way out. Give the duck a squeeze: it tops up your boost for the swim home.',
        accent: PALETTE.accent3,
      },
      onActivate: () => {
        squeeze = 0;
        (ctx.rover as RoverSystem | undefined)?.refillBoost();
        const audio = ctx.audio as AudioSystem | undefined;
        audio?.tone(19, { voice: 'pluck', duration: 0.16, volume: 0.7 });
        audio?.tone(16, { voice: 'pluck', duration: 0.22, volume: 0.7, delay: 0.13 });
        events.emit('ui:notice', { text: 'Quack. Boost topped up.' });
      },
    },
    // The ring lies round the duck's plinth; the duck is its own marker.
    { color: PALETTE.accent3, radius: 2.35, marker: false },
  );
  islandPad.object.position.y = ISLAND.top + 0.06;

  /* -------------------------------------------------------------------- toys */

  const toys = new FloatToys(props, ZONE.center[0], ZONE.center[1], ZONE.radius + 2);
  /** A ball floating on the lake, or standing on the beach where there is no water. */
  const ball = (x: number, z: number, radius: number, top: string, bottom: string): void => {
    const wx = worldX(x, z);
    const wz = worldZ(x, z);
    const ground = ctx.terrain.heightAt(wx, wz);
    const afloat = ground < WATER_LEVEL - radius;
    toys.add(makeBall({ radius, color: top, color2: bottom }), { x: wx, z: wz, y: afloat ? WATER_LEVEL - radius * FLOAT_DRAUGHT - ground : 0 }, { linearDamping: 0.35 });
  };
  ball(11.5, 13, 0.75, color, PALETTE.hull);
  ball(-10.5, 5, 0.75, PALETTE.accent, PALETTE.hull);
  ball(14, -7, 0.75, color, PALETTE.hull);
  ball(11.5, 32.5, 0.75, PALETTE.accent, PALETTE.hull);
  ball(-9.6, 31.4, 0.75, color, PALETTE.hull);
  // Marker floats that have come loose.
  ball(6.5, -17, 0.42, PALETTE.danger, PALETTE.hull);
  ball(-9.5, -8, 0.42, PALETTE.danger, PALETTE.hull);
  ball(19, 7, 0.42, PALETTE.danger, PALETTE.hull);
  ball(-17, 12, 0.42, PALETTE.danger, PALETTE.hull);
  toys.build();

  /* ------------------------------------------------------------------ events */

  const unsubscribe = [
    events.on('activity:countdown', ({ id, count: left }) => {
      if (id !== SPRINT_ID && id !== DIVE_ID) {
        // Someone else's race is being set up: the rover is theirs to hold.
        release();
        withdrawRetries();
        return;
      }
      if ((id === SPRINT_ID ? phase : divePhase) !== 'countdown' || left <= 0) return;
      count = left;
      showLights();
      showBoard();
    }),
    events.on('activity:start', ({ id }) => {
      if (id === DIVE_ID && divePhase === 'countdown') {
        release();
        divePhase = 'run';
        diveClock = 0;
        showLights();
        showBoard();
        return;
      }
      if (id !== SPRINT_ID) {
        release();
        return;
      }
      const rover = ctx.rover as RoverSystem | undefined;
      release();
      phase = 'out';
      idle = 0;
      anchorX = rover ? rover.position.x : 0;
      anchorZ = rover ? rover.position.z : 0;
      activities.setStatus(`Swim to the boom at ${COURSE} m`);
      showLights();
      showBoard();
    }),
    events.on('activity:finish', (outcome) => {
      if (outcome.id !== SPRINT_ID && outcome.id !== DIVE_ID) return;
      const dived = outcome.id === DIVE_ID;
      const def = dived ? dive : sprint;
      // As on the HUD: a first result is only a best worth announcing if it earned a medal.
      const record = outcome.improved && (outcome.previous !== null || outcome.medal !== null);
      result = {
        title: def.title,
        text: formatResult(def, outcome.value),
        note: record ? 'new best' : outcome.medal ? `${outcome.medal} medal` : dived ? 'splashdown' : 'finished',
        seconds: RESULT_SECONDS,
        dived,
      };
      refreshBests();
      const rover = ctx.rover as RoverSystem | undefined;
      if (dived) {
        refreshDiveCard();
        buoys.setMarks(outcome.value);
        marksLit = MARK_SECONDS;
        endDive();
        showLights();
        diveRetry.offer(rover);
        return;
      }
      if (outcome.improved) bestSplit = split;
      refreshCard();
      endRun();
      // The wall takes a finish wider than the three lanes and their triggers.
      swimRetry.offer(rover);
    }),
    events.on('activity:cancel', ({ id }) => {
      if (id === SPRINT_ID) endRun();
      else if (id === DIVE_ID) endDive();
    }),
    events.on('activity:records', () => {
      bestSplit = null;
      result = null;
      refreshBests();
      refreshCard();
      refreshDiveCard();
      showLights();
      showBoard();
    }),
    events.on('rover:respawn', ({ cause }) => {
      const id = activities.current?.def.id;
      if ((phase !== 'idle' && id === SPRINT_ID) || (divePhase !== 'idle' && id === DIVE_ID)) {
        activities.cancel(cause === 'reset' ? 'Rover reset' : cause === 'range' ? 'Rover recalled from the rim' : 'Rover recalled');
      }
      withdrawRetries();
    }),
    // A retry rides with the rover: it must not ride out of the lake with it.
    events.on('rover:travel', withdrawRetries),
    events.on('zone:leave', ({ id }) => {
      if (id === 'lake') withdrawRetries();
    }),
    // Gone to another world: this place is not updated until the rover is back, so nothing may
    // be left half done. (The activity service has cancelled a run of ours by now; this is for
    // whatever that cancel does not reach.)
    events.on('world:change', () => {
      if (phase !== 'idle') endRun();
      if (divePhase !== 'idle') endDive();
      release();
      withdrawRetries();
      pressed = 0;
      if (marksLit > 0) {
        marksLit = 0;
        buoys.setMarks(0);
      }
      if (result) {
        result = null;
        showLights();
        showBoard();
      }
    }),
  ];

  showLights();
  showBoard();

  const debug = {
    get phase(): Phase {
      return phase;
    },
    get divePhase(): DivePhase {
      return divePhase;
    },
    get holding(): boolean {
      return holding;
    },
    pad: { x: padX, z: padZ },
    divePad: { x: divePadX, z: divePadZ },
    /** The shore lamps: where each stands, and its break handle. */
    lamps: built.shoreLamps.map((lamp, i) => ({ x: worldX(lamp.x, lamp.z), z: worldZ(lamp.x, lamp.z), handle: lampBreaks[i] })),
    /** World position of a point of the lake frame. */
    world: (x: number, z: number): { x: number; z: number } => ({ x: worldX(x, z), z: worldZ(x, z) }),
    local: (x: number, z: number): { x: number; z: number } => ({ x: localX(x, z), z: localZ(x, z) }),
    heading: HEADING,
  };
  props.group.userData.debug = debug;

  let boardClock = 0;

  return {
    fixedUpdate(dt) {
      const rover = ctx.rover as RoverSystem | undefined;
      if (rover) bounceOffDuck(dt, rover);
      if (divePhase !== 'idle') {
        const current = activities.current;
        if (!current || current.def.id !== DIVE_ID) endDive();
        else if (rover && current.phase === 'running' && divePhase !== 'countdown') stepDive(dt, rover);
        return;
      }
      if (phase === 'idle') return;
      const run = activities.current;
      // The service is the authority: if the run is gone (or is another place's), so is ours.
      if (!run || run.def.id !== SPRINT_ID) {
        endRun();
        return;
      }
      if (!rover || run.phase !== 'running' || phase === 'countdown') return;

      const p = rover.position;
      const x = localX(p.x, p.z);
      // Distance from the start wall out into the lake.
      const out = PIER.front - localZ(p.x, p.z);

      // Called off when nothing happens for a while, so the clock never runs on unwatched.
      const moved = (p.x - anchorX) ** 2 + (p.z - anchorZ) ** 2;
      if (moved > 9) {
        anchorX = p.x;
        anchorZ = p.z;
        idle = 0;
      } else {
        idle += dt;
      }
      if (idle > IDLE_SECONDS) {
        activities.cancel('No movement: the run was stopped');
        return;
      }
      // Nose against something (the duck on the float, for one) with the throttle held: wheels
      // and paddles cannot steer out of that, and nothing on screen would say so.
      stall = ctx.input.state.throttle > 0.3 && Math.abs(rover.speed) < 0.4 ? stall + dt : 0;
      if (stall > STALL_SECONDS && !coached) {
        coached = true;
        activities.setStatus('Stuck? Reverse to get clear');
        events.emit('ui:notice', { text: 'Stuck against something? Reverse to get clear, then steer round it.' });
      } else if (coached && stall === 0 && Math.abs(rover.speed) > 2) {
        coached = false;
        activities.setStatus(phase === 'out' ? `Swim to the boom at ${COURSE} m` : 'Race back and touch the wall');
      }
      if (run.time > RUN_SECONDS) {
        activities.cancel('Out of time');
        return;
      }

      if (phase === 'out') {
        if (out >= COURSE - NOSE) {
          if (Math.abs(x) <= TURN_REACH) {
            split = run.time;
            activities.split(`${COURSE} m turn`, bestSplit === null ? undefined : split - bestSplit);
            phase = 'back';
            activities.setStatus('Race back and touch the wall');
            showLights();
          } else if (!warned) {
            warned = true;
            activities.setStatus('Turn at the orange boom, between the two poles');
            events.emit('ui:notice', { text: 'The turn only counts at the orange boom, between the two poles.' });
          }
        }
      } else if (out <= NOSE + TOUCH && Math.abs(x) <= PIER.half + PIER.wall + 1.5) {
        activities.finish();
      }
    },

    update(dt, elapsed) {
      const rover = ctx.rover as RoverSystem | undefined;
      props.update(dt, elapsed);

      // The lake is drawn from far off but only moves while someone is close enough to see it move.
      const near = rover ? (rover.position.x - ORIGIN_X) ** 2 + (rover.position.z - ORIGIN_Z) ** 2 < 110 * 110 : false;
      if (near) buoys.update(water, rover ? rover.position : null);
      toys.update(dt, water, rover?.position);

      if (marksLit > 0) {
        marksLit -= dt;
        if (marksLit <= 0) buoys.setMarks(0);
      }
      swimRetry.update(dt, rover);
      diveRetry.update(dt, rover);
      if (result) {
        result.seconds -= dt;
        if (result.seconds <= 0) {
          result = null;
          showLights();
          showBoard();
        }
      }
      if (phase === 'out' || phase === 'back' || divePhase === 'air') {
        boardClock += dt;
        if (boardClock >= 0.1) {
          boardClock = 0;
          showBoard();
        }
      }

      if (squeeze !== Infinity) {
        squeeze += dt;
        // A squeeze and a wobble back; with reduced motion, one gentle press.
        const k = still ? 0.1 * Math.max(0, 1 - squeeze / 0.5) : 0.34 * Math.exp(-5 * squeeze) * Math.cos(squeeze * 17);
        built.duck.scale.set(1 + k * 0.5, 1 - k, 1 + k * 0.5);
        if (squeeze > 1.4) {
          squeeze = Infinity;
          built.duck.scale.set(1, 1, 1);
        }
      }
    },

    dispose() {
      for (const off of unsubscribe) off();
      offerAgain(false);
      offerFoot(false);
      withdrawRetries();
      const running = activities.current?.def.id;
      if (running === SPRINT_ID || running === DIVE_ID) activities.cancel('Closed');
      release();
      // While their colliders still exist: a lamp lying broken is stood up before it is forgotten.
      for (const handle of lampBreaks) handle.remove();
      for (const collider of lampColliders) ctx.physics.removeStatic(collider);
      delete props.group.userData.debug;
      toys.dispose();
      buoys.dispose();
      decals.dispose();
      screen.removeFromParent();
      screenGeometry.dispose();
      screenMaterial.dispose();
      board.dispose();
      lake?.remove();
      props.dispose();
      built.dispose();
    },
  };
}
