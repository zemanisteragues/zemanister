/**
 * CRATER PARK: the playground. No portfolio content here, only reasons to stay: a low-gravity
 * stunt park laid out as a fan from the entrance.
 *
 *   left lane     THE LEAP   run-up, long ramp, a row of canisters to clear, a landing strip
 *                            marked every five metres; the scoreboard shows how far you flew
 *   right lane    THE HOOP   kicker and a giant ring to fly through
 *   straight on   a crate stack to smash, then THE ARENA: a half-pipe full of big balls with a
 *                 goal and the scoreboard at the far end
 *   left flank    the reset pad, and the pennant mast (the landmark) with a domino run round it
 *   right flank   a slalom
 *
 * Positions are in the park frame of playground/frame.ts: `f` metres into the park from its
 * centre along the arrival direction, `r` metres to the right. Distances along a lane are
 * measured from the spawn point, where both lanes start.
 *
 * Measured with the rover as tuned (top speed 14 m/s, 22 boosted, gravity 7.5):
 *   leap   13.0 m/s at the lip: 16 m, wheels 2.7 m up, 1.3 s      boosted 20-21 m/s: 34-36 m, 4 m up
 *   hoop   12.9 m/s at the lip: 18 m, 2.8 m up, through the ring at 3.7 m      boosted: 37-41 m, at 4.2-4.5 m
 * A boosted jump lands inside the park but needs the open ground beyond it to stop.
 *
 * DRAW CALLS. What never moves is merged into a mesh per material (playground/batch.ts). The
 * loose toys, some ninety of fifteen kinds, are one mesh while they lie still, and an instance
 * of their kind's batch only while they move (playground/toys.ts). At rest they cost one draw
 * call and one more in the shadow pass, where a batch per kind was fifteen of each, and those
 * were in the Moon's busiest view, the one from the Comms Array's spawn (29 were counted
 * there). Reckoned, not driven.
 *
 * DEBUG. `__zemanister.systems['zone:playground'].debug`:
 *   draws   what the place hands the renderer as it stands, counted when read: `main`, the draw
 *           calls of the main pass, and `casters`, those of them the shadow pass draws again
 *   toys    the loose toys: `total`; `awake`, the bodies awake; `moving`, those drawn as
 *           instances; `meshes`, the toys' meshes with something to draw (with the park at
 *           rest 1, or 2 on the low tier, where canisters and pylons throw no shadow)
 * And on `scene.getObjectByName('playground').userData`: `park` (the scores, the toys, the
 * dominoes down) and `breakables` (the flag).
 */
import * as THREE from 'three';
import { PALETTE } from '../../config';
import {
  breakHandle,
  createPropSet,
  makeBillboard,
  makeCanister,
  makeBall,
  makeCrate,
  makeDomino,
  makeFlag,
  makeGateway,
  makeHalfPipe,
  makeKicker,
  makeLightStrip,
  makePylon,
  makeRamp,
} from '../props';
import type { CrateTone, Placement, PropLike } from '../props';
import type { AudioSystem, CardData, GameContext, SfxName, System } from '../../types';
import { StaticBatch } from './playground/batch';
import { CENTER_X, CENTER_Z, SPAWN_F, SPAWN_R, ZONE, headingOf, makeLane, spot, worldX, worldZ } from './playground/frame';
import { Burst } from './playground/fx';
import { makeGoal } from './playground/goal';
import { makeHoop } from './playground/hoop';
import { makeGroundText } from './playground/markings';
import { makePennantMast } from './playground/mast';
import { formatMetres, makeScoreboard, type Scores } from './playground/scoreboard';
import { ToyBox, type Toy } from './playground/toys';

/* ------------------------------------------------------------------ layout */

/** Both stunt lanes fan out from where the visitor arrives, this far either side of straight on. */
const LANE_BEARING = (18 * Math.PI) / 180;
const LANE_HALF_WIDTH = 2.7;

const ARCH_F = SPAWN_F + 5.5;

/** The leap: distances along its lane from the spawn point. */
const LEAP = { rampStart: 18, rampLength: 8, rampHeight: 2, lip: 26, marksFrom: 10, marksTo: 40 } as const;
/**
 * The hoop lane. The ring stands where a jump off the kicker is near its highest at any speed;
 * `flight` is how far past the lip the rover lands at its ordinary top speed (measured).
 */
const HOOP = { kickerStart: 18, kickerLength: 5, kickerHeight: 1.1, ring: 31, flight: 18.4 } as const;

const STACK_F = -4;
const ARENA = { from: 12, to: 30, width: 16, wall: 3 } as const;
const GOAL_F = ARENA.to + 0.35;
const BOARD_F = GOAL_F + 4.6;

const MAST = { f: 14, r: -29.5, reach: 6, height: 15.2 } as const;
/**
 * The run starts with a straight `entry`, swings `swing` metres to the left over `bend` metres
 * and then goes `sweep` round the mast. The straight matters: a rover that rolls on after its
 * push keeps hitting slabs that are still in line, instead of shoving the first few off the run.
 */
const DOMINO = { radius: 4.6, entry: 7, bend: 12, swing: 5, sweep: (285 * Math.PI) / 180, pitch: 0.8 } as const;

const RESET = { f: -19.5, r: -14.5 } as const;
/** Pylons far enough apart to weave at about half speed. */
const SLALOM = { offset: 10.5, from: 14, step: 9.6, count: 6 } as const;

const BALL_RADIUS = 0.85;

/* ------------------------------------------------------------------- zone */

interface BallState {
  toy: Toy;
  inGoal: boolean;
  /** Seconds until a scored ball is put back on its spot; 0 when not pending. */
  returnIn: number;
  /** Seconds it has been lying still outside the arena. */
  stray: number;
}

/** What the place shows of itself (see DEBUG in the header). */
export interface PlaygroundDebug {
  readonly draws: { main: number; casters: number };
  readonly toys: { total: number; awake: number; moving: number; meshes: number };
}

export function createPlaygroundZone(ctx: GameContext): System & { readonly debug: PlaygroundDebug } {
  const detail = ctx.quality.settings.detail;
  const rich = detail >= 0.6;
  const still = ctx.reducedMotion;
  const color = ZONE.color;

  const props = createPropSet(ctx, 'playground');
  const batch = new StaticBatch(props.group);
  const toys = new ToyBox(props, CENTER_X, CENTER_Z, ZONE.radius + 1, ZONE.radius + 14);
  // Every painted kit part shares one material; the park's own parts join it.
  const paint = (makeCrate().children[0] as THREE.Mesh).material as THREE.Material;
  const marks = batch.sculpt(paint, false);
  const groundText = makeGroundText(PALETTE.trim);

  /** Stand a prop that never moves: colliders from the kit, drawing merged into the batch. */
  const stand = <T extends PropLike>(prop: T, at: Placement): T => {
    props.place(prop, at);
    batch.bake(prop instanceof THREE.Object3D ? prop : prop.object);
    return prop;
  };

  /** Paint a rectangle on the ground: `across` × `along` metres, centred, for a traveller on `heading`. */
  const paintRect = (x: number, z: number, heading: number, across: number, along: number, tint: string): void => {
    const rx = (Math.cos(heading) * across) / 2;
    const rz = (-Math.sin(heading) * across) / 2;
    const fx = (-Math.sin(heading) * along) / 2;
    const fz = (-Math.cos(heading) * along) / 2;
    const y = 0.03;
    marks.quad([x - rx - fx, y, z - rz - fz], [x + rx - fx, y, z + rz - fz], [x + rx + fx, y, z + rz + fz], [x - rx + fx, y, z - rz + fz], tint);
  };

  /** Paint a chevron pointing along `heading`. */
  const paintChevron = (x: number, z: number, heading: number, size: number, tint: string): void => {
    const y = 0.03;
    const at = (side: number, along: number): [number, number, number] => [
      x + Math.cos(heading) * side - Math.sin(heading) * along,
      y,
      z - Math.sin(heading) * side - Math.cos(heading) * along,
    ];
    const thick = size * 0.42;
    marks.quad(at(-size, -size * 0.5), at(0, size * 0.5 - thick), at(0, size * 0.5), at(-size, -size * 0.5 + thick), tint);
    marks.quad(at(size, -size * 0.5), at(size, -size * 0.5 + thick), at(0, size * 0.5), at(0, size * 0.5 - thick), tint);
  };

  /** Paint a ring on the ground. */
  const paintRing = (x: number, z: number, inner: number, outer: number, tint: string): void => {
    const y = 0.03;
    const steps = rich ? 28 : 16;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const b = ((i + 1) / steps) * Math.PI * 2;
      marks.quad(
        [x + Math.sin(a) * inner, y, z + Math.cos(a) * inner],
        [x + Math.sin(a) * outer, y, z + Math.cos(a) * outer],
        [x + Math.sin(b) * outer, y, z + Math.cos(b) * outer],
        [x + Math.sin(b) * inner, y, z + Math.cos(b) * inner],
        tint,
      );
    }
  };

  /* ---------------------------------------------------------- entrance */

  stand(makeGateway({ label: ZONE.name, sublabel: ZONE.subtitle, color, span: 13, height: 6.1 }), spot(ARCH_F, 0));
  // The owner's flag by the gate, facing whoever arrives. It is the one piece of street
  // furniture in the park, so it stays a prop of its own (not merged into the batch): rammed,
  // its pole snaps and falls with the cloth, as the kit's flags do.
  const flagAt = spot(ARCH_F - 2, 9.5, Math.PI);
  const flag = props.place(makeFlag({ label: ctx.content.owner.initials, color, height: 5.6 }), flagAt);

  /* ------------------------------------------------------------- lanes */

  const leapLane = makeLane(SPAWN_F, SPAWN_R, -LANE_BEARING);
  const hoopLane = makeLane(SPAWN_F, SPAWN_R, LANE_BEARING);

  // Run-up lights from just inside the arch to the foot of each ramp.
  for (const [lane, tint, until] of [
    [leapLane, PALETTE.accent, LEAP.rampStart],
    [hoopLane, PALETTE.accent2, HOOP.kickerStart],
  ] as const) {
    const length = (until - 8.4) / 2;
    // The lanes start as one, so their inner edges are only lit once they have parted.
    const inner = lane === leapLane ? 1 : -1;
    for (const side of [-1, 1]) {
      for (let i = side === inner ? 1 : 0; i < 2; i++) {
        stand(makeLightStrip({ length: length - 0.3, color: tint, dashes: rich ? 5 : 0 }), lane.spot(8.4 + length * (i + 0.5), side * (LANE_HALF_WIDTH + 0.2)));
      }
    }
  }

  // The leap.
  stand(makeRamp({ width: 5, length: LEAP.rampLength, height: LEAP.rampHeight, color: PALETTE.accent }), leapLane.spot(LEAP.rampStart + LEAP.rampLength / 2));
  groundText.add('LEAP', { x: leapLane.x(12.6), z: leapLane.z(12.6), heading: leapLane.heading, length: 2.6 });
  for (let i = 0; i < 6; i++) {
    toys.add('canister', makeCanister({ color: i % 2 === 0 ? PALETTE.accent2 : PALETTE.accent3 }), leapLane.spot(LEAP.lip + 3.6 + i * 1.35, 0, i * 1.1), { shadow: rich, lull: true });
  }
  // Landing strip: a tick every five metres from the lip, numbered every ten.
  for (let d = LEAP.marksFrom; d <= LEAP.marksTo; d += 5) {
    const s = LEAP.lip + d;
    const major = d % 10 === 0;
    paintRect(leapLane.x(s), leapLane.z(s), leapLane.heading, major ? 6.4 : 4.4, major ? 0.34 : 0.2, major ? PALETTE.accent : PALETTE.trim);
    // The number sits just short of its line, which also keeps the last one inside the park's disc.
    if (major) groundText.add(String(d), { x: leapLane.x(s - 1.75, -2.1), z: leapLane.z(s - 1.75, -2.1), heading: leapLane.heading, length: 1.9, squeeze: 0.6 });
  }
  for (const side of [-1, 1]) {
    const from = LEAP.lip + LEAP.marksFrom - 2;
    const to = LEAP.lip + LEAP.marksTo + 1;
    paintRect(leapLane.x((from + to) / 2, side * 3.2), leapLane.z((from + to) / 2, side * 3.2), leapLane.heading, 0.16, to - from, PALETTE.trim);
  }

  // The hoop.
  stand(makeKicker({ width: 5, length: HOOP.kickerLength, height: HOOP.kickerHeight, color: PALETTE.accent2 }), hoopLane.spot(HOOP.kickerStart + HOOP.kickerLength / 2));
  groundText.add('HOOP', { x: hoopLane.x(12.6), z: hoopLane.z(12.6), heading: hoopLane.heading, length: 2.6 });
  const hoop = stand(makeHoop({ paint, color: PALETTE.accent2, accent: color, detail, reducedMotion: still }), hoopLane.spot(HOOP.ring));
  // A target where a jump at ordinary speed comes down.
  const touchdown = HOOP.kickerStart + HOOP.kickerLength + HOOP.flight;
  paintRing(hoopLane.x(touchdown), hoopLane.z(touchdown), 3.3, 3.62, PALETTE.accent2);
  paintRing(hoopLane.x(touchdown), hoopLane.z(touchdown), 1.5, 1.72, PALETTE.trim);
  paintRing(hoopLane.x(touchdown), hoopLane.z(touchdown), 0, 0.42, PALETTE.accent2);
  const hoopBurst = new Burst(PALETTE.accent2, still);
  hoopBurst.object.position.y = hoop.centerY;
  hoop.object.add(hoopBurst.object);

  /* ------------------------------------------------------- straight on */

  // Crate stack: a pyramid across the axis, five wide.
  const tones: CrateTone[] = ['dark', 'hull', 'orange', 'teal'];
  for (let row = 0; row < 5; row++) {
    const count = 5 - row;
    for (let i = 0; i < count; i++) {
      toys.add('crate', makeCrate({ tone: tones[(row + i * 2) % tones.length] }), spot(STACK_F, (i - (count - 1) / 2) * 1.04, 0, { y: row * 1.02 }));
    }
  }

  // The arena: a half-pipe whose walls send the balls back, closed at the far end by the goal.
  const arenaLength = ARENA.to - ARENA.from;
  stand(makeHalfPipe({ width: ARENA.width, length: arenaLength, height: ARENA.wall, color }), spot((ARENA.from + ARENA.to) / 2, 0));
  groundText.add('ARENA', { x: worldX(ARENA.from - 4.5, 0), z: worldZ(ARENA.from - 4.5, 0), heading: headingOf(0), length: 2.6 });
  paintRect(worldX(ARENA.from - 0.6, 0), worldZ(ARENA.from - 0.6, 0), headingOf(0), 7, 0.3, color);

  const goal = stand(makeGoal({ paint, color, detail, reducedMotion: still }), spot(GOAL_F, 0, Math.PI));
  const goalBurst = new Burst(PALETTE.accent3, still);
  goalBurst.object.position.set(0, goal.height / 2, -0.3);
  goal.object.add(goalBurst.object);
  /** Depth into the goal is distance along this lane; `across` is the offset from its middle. */
  const goalLane = makeLane(GOAL_F, 0, 0);

  const scores: Scores = { hoops: 0, goals: 0, best: 0, last: 0 };
  const board = makeScoreboard(ZONE.name, color);
  board.show(scores);
  stand(makeBillboard({ width: 6, height: 3, clearance: 4.3, color, texture: board.texture }), spot(BOARD_F, 0, Math.PI));

  // Balls racked like a triangle pointing at the entrance.
  const ballColors = [PALETTE.accent, PALETTE.accent2, PALETTE.danger];
  const balls: BallState[] = [];
  let ballIndex = 0;
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i <= row; i++) {
      const toy = toys.add(
        'ball',
        makeBall({ radius: BALL_RADIUS, color: ballColors[ballIndex++ % ballColors.length] }),
        spot(ARENA.from + 5 + row * 1.56, (i - row / 2) * 1.8, 0.4 * ballIndex),
        { linearDamping: 0.3, restitution: 0.6, lull: true },
      );
      balls.push({ toy, inGoal: false, returnIn: 0, stray: 0 });
    }
  }

  /* -------------------------------------------------------- left flank */

  const mast = stand(
    makePennantMast({
      paint,
      color,
      height: MAST.height,
      reach: MAST.reach,
      // Five-fold, with the post on the side of the leap's landing strip left out.
      posts: [18, 162, 234, 306].map((deg) => (deg * Math.PI) / 180),
      detail,
      reducedMotion: still,
    }),
    spot(MAST.f, MAST.r),
  );

  // Domino run: straight in from the forecourt, an S-bend, then round the mast.
  const dominoLine = MAST.r + DOMINO.radius;
  const path: [number, number][] = [[MAST.f - DOMINO.bend - DOMINO.entry, dominoLine + DOMINO.swing]];
  for (let i = 0; i < 40; i++) {
    const u = i / 40;
    path.push([MAST.f - DOMINO.bend * (1 - u), dominoLine + DOMINO.swing * (1 - u * u * (3 - 2 * u))]);
  }
  for (let i = 0; i <= 60; i++) {
    const angle = (DOMINO.sweep * i) / 60;
    path.push([MAST.f + Math.sin(angle) * DOMINO.radius, MAST.r + Math.cos(angle) * DOMINO.radius]);
  }
  const dominoes: Toy[] = [];
  let travelled = 0;
  let next = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    const [f0, r0] = path[i];
    const [f1, r1] = path[i + 1];
    const length = Math.hypot(f1 - f0, r1 - r0);
    // One slab every `pitch` metres of path, each facing along it.
    while (next <= travelled + length) {
      const t = (next - travelled) / length;
      const pips = ([[1, 2], [3, 1], [2, 4], [5, 3]] as const)[dominoes.length % 4];
      dominoes.push(toys.add('domino', makeDomino({ pips }), spot(f0 + (f1 - f0) * t, r0 + (r1 - r0) * t, Math.atan2(r1 - r0, f1 - f0))));
      next += DOMINO.pitch;
    }
    travelled += length;
  }
  const [dominoF, dominoR] = path[0];
  groundText.add('DOMINOES', { x: worldX(dominoF - 6.6, dominoR), z: worldZ(dominoF - 6.6, dominoR), heading: headingOf(0), length: 2.2 });
  for (let i = 0; i < 2; i++) paintChevron(worldX(dominoF - 2.7 + i * 1.1, dominoR), worldZ(dominoF - 2.7 + i * 1.1, dominoR), headingOf(0), 0.8, color);

  /* ------------------------------------------------------- right flank */

  const slalomLane = makeLane(hoopLane.f(0, SLALOM.offset), hoopLane.r(0, SLALOM.offset), LANE_BEARING);
  for (let i = 0; i < SLALOM.count; i++) {
    const s = SLALOM.from + i * SLALOM.step;
    toys.add('pylon', makePylon({ color: i % 2 === 0 ? PALETTE.accent : PALETTE.accent2 }), slalomLane.spot(s, 0, 0, { scale: 1.5 }), { shadow: rich });
    // Which side to pass: a chevron leaning round each pylon.
    const side = i % 2 === 0 ? 1 : -1;
    paintChevron(slalomLane.x(s - 2.4, side * 1.7), slalomLane.z(s - 2.4, side * 1.7), slalomLane.heading - side * 0.4, 0.6, PALETTE.trim);
  }
  // Dashed edges, so the course reads as a lane and not as six stray cones.
  for (const side of [-1, 1]) {
    for (let d = SLALOM.from - 3.6; d < SLALOM.from + (SLALOM.count - 1) * SLALOM.step + 3; d += 2.4) {
      // The lane runs out towards the rim: stop painting where the park's disc ends.
      if (Math.hypot(slalomLane.f(d, side * 3.9), slalomLane.r(d, side * 3.9)) > ZONE.radius - 1.8) continue;
      paintRect(slalomLane.x(d, side * 3.9), slalomLane.z(d, side * 3.9), slalomLane.heading, 0.16, 1.2, PALETTE.trim);
    }
  }
  groundText.add('SLALOM', { x: slalomLane.x(SLALOM.from + SLALOM.step * 0.5), z: slalomLane.z(SLALOM.from + SLALOM.step * 0.5), heading: slalomLane.heading, length: 2 });

  // Reset pad.
  const resetX = worldX(RESET.f, RESET.r);
  const resetZ = worldZ(RESET.f, RESET.r);
  const resetBurst = new Burst(color, still);
  resetBurst.object.position.set(resetX, 0.12, resetZ);
  resetBurst.object.rotation.x = -Math.PI / 2;
  props.group.add(resetBurst.object);

  const card: CardData = {
    kicker: `${ZONE.name} · ${ZONE.subtitle}`,
    title: 'Reset the park',
    body: 'Low gravity, loose cargo and nothing that stays broken. Take the leap, fly through the hoop, smash the crate stack, score in the arena, tip the dominoes. This pad puts every toy back where it started.',
    facts: [
      { label: 'Hoops', value: '0' },
      { label: 'Goals', value: '0' },
      { label: 'Best leap', value: '–' },
    ],
    tags: ['Leap', 'Hoop', 'Arena', 'Dominoes', 'Slalom'],
    accent: color,
  };
  const play = (name: SfxName, opts?: { volume?: number; rate?: number }): void => {
    // The audio system is installed after the zones, and may have failed to start.
    (ctx.audio as AudioSystem | undefined)?.play(name, opts);
  };
  props.beacon(
    {
      id: 'playground-reset',
      position: new THREE.Vector3(resetX, 0, resetZ),
      radius: 3.2,
      prompt: 'Reset the park',
      card,
      onFocus: () => {
        const facts = card.facts;
        if (!facts) return;
        facts[0].value = String(scores.hoops);
        facts[1].value = String(scores.goals);
        facts[2].value = scores.best > 0 ? `${formatMetres(scores.best)} m` : '–';
      },
      onActivate: () => {
        toys.reset();
        // The flag by the gate too, if it lies broken (the pad is well clear of where it stands).
        breakHandle(flag)?.restore();
        for (const ball of balls) {
          ball.inGoal = false;
          ball.returnIn = 0;
          ball.stray = 0;
        }
        resetBurst.fire(1.6, 7);
        mast.celebrate();
        play('respawn');
      },
    },
    { color, radius: 1.8 },
  );

  /* ------------------------------------------------------------- build */

  batch.build();
  toys.build();
  groundText.build(props.group);

  /* ----------------------------------------------------------- scoring */

  const _centre = new THREE.Vector3();
  let hoopSide = 0;
  const leap = { armed: false, air: 0, time: 0, prev: 0 };
  const leapBurst = new Burst(PALETTE.accent, still);
  leapBurst.object.position.set(CENTER_X, 0.12, CENTER_Z);
  leapBurst.object.rotation.x = -Math.PI / 2;
  props.group.add(leapBurst.object);

  const scoreHoop = (): void => {
    scores.hoops++;
    board.show(scores);
    hoop.celebrate();
    hoopBurst.fire(hoop.inner * 0.9, hoop.inner * 2.1);
    mast.celebrate();
    play('zone', { rate: 1.5 });
  };

  const scoreGoal = (): void => {
    scores.goals++;
    board.show(scores);
    goal.celebrate();
    goalBurst.fire(1.2, 5);
    mast.celebrate();
    play('zone', { rate: 2 });
  };

  const scoreLeap = (distance: number, x: number, z: number): void => {
    scores.last = distance;
    const record = distance > scores.best;
    if (record) scores.best = distance;
    board.show(scores);
    leapBurst.object.position.set(x, 0.12, z);
    leapBurst.fire(1.2, record ? 5 : 3.2);
    if (record) mast.celebrate();
    play('ping', { rate: record ? 1.25 : 1 });
  };

  const arenaHalf = ARENA.width / 2 + 1.4;

  // For tests and the console: `scene.getObjectByName('playground').userData.breakables`.
  const flagBreak = breakHandle(flag);
  props.group.userData.breakables = flagBreak ? [{ name: 'flag', x: flagAt.x, z: flagAt.z, handle: flagBreak }] : [];

  // For tests and the console: `scene.getObjectByName('playground').userData.park`.
  props.group.userData.park = {
    scores,
    toys,
    get dominoesDown(): number {
      let down = 0;
      // A slab counts as down once it leans more than 60° from upright.
      for (const { handle } of dominoes) {
        const q = handle.object.quaternion;
        if (1 - 2 * (q.x * q.x + q.z * q.z) < 0.5) down++;
      }
      return down;
    },
    dominoes: dominoes.length,
  };

  const draws = { main: 0, casters: 0 };
  /** Count what the place hands the renderer as it stands (see DEBUG in the header). On request only, never in a frame. */
  const census = (): { main: number; casters: number } => {
    draws.main = draws.casters = 0;
    props.group.traverseVisible((node) => {
      const drawn = (node as THREE.Mesh).isMesh || (node as THREE.Points).isPoints || (node as THREE.Sprite).isSprite;
      // What the far-cull has left out (a layer mask of nothing) and an empty batch are not drawn.
      if (!drawn || !node.layers.test(ctx.camera.layers) || (node as THREE.InstancedMesh).count === 0) return;
      draws.main++;
      if (node.castShadow && ctx.quality.settings.shadows) draws.casters++;
    });
    return draws;
  };
  const toyCount = { total: 0, awake: 0, moving: 0, meshes: 0 };

  return {
    debug: {
      get draws() {
        return census();
      },
      get toys() {
        toyCount.total = toys.all.length;
        toyCount.awake = toys.awake;
        toyCount.moving = toys.moving;
        toyCount.meshes = toys.meshes;
        return toyCount;
      },
    },

    update(dt, elapsed) {
      const rover = ctx.rover as GameContext['rover'] | undefined;
      props.update(dt, elapsed);
      toys.update(dt, rover?.position);
      hoopBurst.update(dt);
      goalBurst.update(dt);
      leapBurst.update(dt);
      resetBurst.update(dt);

      if (rover) {
        const p = rover.position;

        // Hoop: the rover's centre crosses the ring's plane, inside the ring, off the ground.
        const side = hoopLane.along(p.x, p.z) - HOOP.ring;
        if (hoopSide !== 0 && side !== 0 && side > 0 !== hoopSide > 0 && Math.abs(side) < 3 && !rover.grounded && p.y > 1.7) {
          const across = hoopLane.across(p.x, p.z);
          const up = p.y - hoop.centerY;
          const reach = hoop.inner - 0.8;
          if (across * across + up * up < reach * reach) scoreHoop();
        }
        hoopSide = side;

        // Leap: armed by leaving the ramp over its lip, measured where the wheels come down.
        const s = leapLane.along(p.x, p.z);
        // A respawn or fast travel in mid-air is not a landing.
        if (Math.abs(s - leap.prev) > 4) leap.armed = false;
        if (!leap.armed) {
          if (leap.prev < LEAP.lip && s >= LEAP.lip && s - leap.prev < 3 && Math.abs(leapLane.across(p.x, p.z)) < 2.7 && p.y > LEAP.rampHeight * 0.8 && rover.speed > 4) {
            leap.armed = true;
            leap.air = 0;
            leap.time = 0;
          }
        } else {
          leap.time += dt;
          if (!rover.grounded) {
            leap.air += dt;
          } else if (leap.air > 0.25) {
            leap.armed = false;
            scoreLeap(s - LEAP.lip, p.x, p.z);
          } else if (leap.time > 0.7) {
            leap.armed = false;
          }
          if (leap.time > 15) leap.armed = false;
        }
        leap.prev = s;
      }

      // Goals, and balls that got away.
      for (let i = 0; i < balls.length; i++) {
        const ball = balls[i];
        if (ball.returnIn > 0) {
          ball.returnIn -= dt;
          // Back on its spot, unless the rover is parked there: then try again next frame.
          if (ball.returnIn <= 0) {
            if (toys.tryHome(ball.toy)) {
              ball.returnIn = 0;
              ball.inGoal = false;
            } else {
              ball.returnIn = 0.001;
            }
          }
          continue;
        }
        const object = ball.toy.handle.object;
        // The body's origin is the point the ball first stood on, so it orbits the centre as the ball rolls.
        _centre.set(0, BALL_RADIUS, 0).applyQuaternion(object.quaternion).add(object.position);
        const depth = goalLane.along(_centre.x, _centre.z);
        const across = goalLane.across(_centre.x, _centre.z);
        const inside = depth > 0.25 && depth < goal.depth && Math.abs(across) < goal.halfWidth && _centre.y < goal.height;
        if (inside && !ball.inGoal) {
          ball.inGoal = true;
          ball.returnIn = 3.5;
          scoreGoal();
          continue;
        }
        if (!inside) ball.inGoal = false;
        // Lying still anywhere but on the arena floor (or in the goal): it is no use there.
        const outside = depth < ARENA.from - 3 - GOAL_F || (depth > 0.25 && !inside) || Math.abs(across) > arenaHalf;
        if (outside && ball.toy.handle.body.isSleeping()) {
          ball.stray += dt;
          if (ball.stray > 6 && toys.tryHome(ball.toy)) ball.stray = 0;
        } else {
          ball.stray = 0;
        }
      }
    },

    dispose() {
      hoopBurst.dispose();
      goalBurst.dispose();
      leapBurst.dispose();
      resetBurst.dispose();
      groundText.dispose();
      toys.dispose();
      batch.dispose();
      board.dispose();
      delete props.group.userData.park;
      delete props.group.userData.breakables;
      props.dispose();
    },
  };
}
