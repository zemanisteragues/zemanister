/**
 * THE WORKSHOP: a yard of eight workbenches under a copper mast, east of Ceres's landing
 * pad, where the visitor throws switches to see how this site is built.
 *
 * Each bench has a pad. The rover drives onto it and uses it (the ordinary interact control:
 * no new key, no hold, nothing switched by bumping), the lever is thrown, and the world round
 * the rover changes. All of it is the real thing, read from or switched in the running engine:
 *
 *   WIREFRAME  every triangle of the picture as three lines                  (workshop/wire.ts)
 *   SHAPES     every collider in outline, the ground's height grid and the
 *              rover's own hull and wheel rays among them                    (workshop/shapes.ts)
 *   METERS     the frame's draw calls and triangles on the HUD against the
 *              budget this world is held to, a sweep of frame times on the
 *              bench                                                          (workshop/meter.ts)
 *   BEND       the planet's curve rolled out flat (`claimFlat`, src/core/edge.ts),
 *              along a copper ruler laid on the ground                       (workshop/ruler.ts)
 *   CELLS      the stream's cells drawn on the land, lit as they are built;
 *              and a pad that releases the land and lets it build again      (workshop/cells.ts)
 *   GLOW       the post chain stood aside (`claimPostAside`, src/render/postfx.ts)
 *   SEED DIAL  a rock and this world's own plant, grown from a number        (workshop/seed.ts)
 *   THE FRAME  a board: one frame, in the order the game runs it
 *
 * THE LEASHES (workshop/breaker.ts). The four that change the picture itself (wireframe,
 * shapes, bend, glow) go back the moment the rover is more than YARD.leave from the yard's
 * middle; the meters and the cells go with the rover anywhere on Ceres's ground, because what
 * they show is what changes as it drives. The breaker's pad by the gate, the reset control, a
 * run, a ship, a flight, a quick trip and leaving the world put everything back at once, from
 * the event itself: the flags are back before another world is drawn. The workshop's own
 * benches, lamps, instruments, pads and boards stay solid and readable whatever is thrown.
 *
 * WHAT IS BUILT WHEN. With the place: what stands (the benches, the gate lamps, the pads, the
 * two boards, the mast, the instruments, the crate and the ball, the Ushers), all with
 * programs the world has drawn before. NOT with the place: the cells' ribbons, the collider
 * lines and their one new program, the ruler, the dial's two specimens, and everything the
 * wireframe needs. Those are made by THE WARM-UP, which starts only for a visitor who has been
 * in the yard below YARD.stillSpeed for YARD.stillSeconds (a lap at boost never starts it), or
 * at a lever's first throw. It is a list of small pieces of work, each a few milliseconds,
 * run through `ctx.stream.run` inside the frame budget, in four stages: `parts` (what is
 * shown), `wire` (programs acquired: three starts their link), then the wait for the links
 * (asked once a frame from `update`: a job that yields in order to wait is only called again
 * in the same frame), `first use` (each linked program used once) and `indices` (the
 * wireframe's index of every geometry, drawn into a pixel of the workshop's own). A lever
 * thrown before its part is done waits behind a pulsing lamp, says how far its part has come,
 * and has that part done first. Where the browser cannot link in the background a link blocks
 * wherever its program is first used: there nothing of the programs is warmed on approach, and
 * all of it starts at the first throw of a lever that needs it.
 *
 * `ctx.state.inspecting` is true while the rover is in the yard with one of the four that
 * change the picture thrown, or a rebuild begun there is still building: the watchdogs that
 * give up quality do not judge those frames.
 *
 * THE WORDS on the benches are facts about the code, with their numbers imported from it
 * (workshop/words.ts). The gate board is the owner's own card of the project this site is.
 *
 * RULES IT KEEPS. No cut-scene: the camera, the controls and the HUD are the visitor's
 * throughout. A sentence for every change of state, a `say` on the readout. Levers and lamps
 * change at once and nothing pulses with reduced motion. Nothing in `update` may throw: the
 * whole of it runs inside a catch that trips the breaker and logs once. No allocation per
 * frame with nothing being warmed. `dispose` undoes everything.
 *
 * DEBUG: `window.__zemanister.systems['ceres:workshop'].debug` (`WorkshopDebug` below): the
 * yard and its pads, every lever's state, `flip`, `trip`, `rebuild`, `turn`, the warm-up
 * (`warm.start()`, and `warm.parallel`, which a test may set false), what the wireframe
 * flagged and took, the collider lines, the meters, the bend, the cells, the glow, the seed,
 * what is kept and whether a call from another world is standing.
 */
import * as THREE from 'three';
import { WORLDS } from '../../../config';
import { EDGE } from '../../../contract/edge';
import { WORKSHOP_CALL, type LeverId } from '../../../contract/workshop';
import { claimFlat, edge } from '../../../core/edge';
import { BEND } from '../../../render/bend';
import { claimPostAside, postDrawnBy } from '../../../render/postfx';
import type { CardData, DynamicHandle, GameContext, Interactable, System } from '../../../types';
import type { Band, Beings, SpotDef } from '../../../world/life';
import { createPropSet, headingTo, makeBall, makeBeaconPadRow, makeBillboard, makeCrate, makeMast, type Billboard } from '../../../world/props';
import { makeTextPanel, type TextPanel } from '../../../world/text';
import { COPPER, WORKSHOP_GROUND, ringSpot, spotOf } from './layout';
import { standUshers } from './ushers';
import { EASEL, adoptPaint, createBenches, keptMaterials, solidCheck, type Pose } from './workshop/benches';
import { createBreaker, type LeverState } from './workshop/breaker';
import { createCells } from './workshop/cells';
import { createLines, type Lines } from './workshop/lines';
import { createMeter } from './workshop/meter';
import { BENCH_ORDER, DEG, GATE, LEVERS, LEVER_ORDER, PAD_ORDER, SHED, SWITCH, YARD, checkPads, layoutOf, type BenchId, type PadId } from './workshop/plan';
import { createRuler } from './workshop/ruler';
import { createSeed } from './workshop/seed';
import { createShapes } from './workshop/shapes';
import { createWire, type WarmOwner, type WarmStage, type WarmTask } from './workshop/wire';
import {
  ALL_BACK,
  POINT,
  PROMPT,
  REFUSED,
  TELL,
  bendCard,
  breakerCard,
  cellsCard,
  frameCard,
  gateCard,
  glowCard,
  leavingNotice,
  meterCard,
  projectOf,
  rebuildCard,
  rebuildNotice,
  rebuiltNotice,
  seedCard,
  seedNotice,
  shapesCard,
  warmingPrompt,
  wireCard,
} from './workshop/words';

const WORLD = 'ceres';
/** The gate board: its screen, and how high its foot stands (the project yard's own count board). */
const BOARD = { width: 3.2, height: 1.8, clearance: 1.2 } as const;
/** The order the warm-up's stages come in. */
const STAGE_RANK: Readonly<Record<WarmStage, number>> = { parts: 0, wire: 1, 'first use': 2, indices: 3 };
/** A waiting lever's prompt is written again this often at the most, seconds. */
const PROMPT_EVERY = 0.25;

const _at = new THREE.Vector3();
const _turn = new THREE.Quaternion();
const _size = new THREE.Vector3();

/** What a test reads (`window.__zemanister.systems['ceres:workshop'].debug`). */
export interface WorkshopDebug {
  /** The yard: its middle, its radius, the leave radius. */
  readonly place: { x: number; z: number; radius: number; leave: number };
  /** Whether the rover counts as in it now. */
  readonly inPlace: boolean;
  /** Free on Ceres's ground: the leash of the two that are carried. */
  readonly atLarge: boolean;
  /** Every pad: where it lies, the heading that faces what it works (the bend's: straight out of the world, along its ruler), its interactable's id. Allocates. */
  readonly spots: Record<PadId, { x: number; z: number; heading: number; interactable: string }>;
  /** The least distance between two pads' centres as built, and the rule it is held to. */
  readonly pads: { least: number; rule: number };
  /** Where the walk ends: the way in, and the two lamp posts it runs between. */
  readonly gate: { x: number; z: number; heading: number; lamps: { x: number; z: number }[] };
  readonly levers: Record<LeverId, { on: boolean; leash: 'yard' | 'world'; state: LeverState; why: string }>;
  /** What the pad does. False where it was refused. */
  flip(id: LeverId, on?: boolean): boolean;
  trip(): void;
  readonly trips: number;
  readonly lastTrip: string;
  /**
   * The warm-up. `state` is 'done' only when every program taken is LINKED and has been used
   * once and every index is built. `parallel`: the browser links in the background (settable
   * to false by a test: then nothing of the programs is warmed before a lever's first throw).
   * `programs`: what the warm-up added to the renderer's: the wireframe's variants, the
   * workshop's own (its line program, the throwaway's), and what the canvas needed.
   */
  readonly warm: {
    readonly state: 'idle' | 'running' | 'done';
    readonly stage: '' | WarmStage | 'link';
    parallel: boolean;
    readonly steps: number;
    readonly worstMs: number;
    readonly pending: number;
    readonly programs: { variants: number; own: number; post: number };
    start(): void;
  };
  /** `kept`: materials of the furniture, never flagged. `late`: pairs first seen while their material was in lines. `throwMs`: from the update that last set the flags to the next. */
  readonly wire: { materials: number; flagged: number; kept: number; variants: number; geometries: number; indexSteps: number; late: number; throwMs: number; programsBefore: number; programsAfter: number };
  /** What must always read 0: meshes of the furniture still on the kit's shared paint; materials of the furniture whose `wireframe` is true. */
  readonly solid: { sharedPaint: number; wired: number };
  readonly shapes: { built: boolean; fixed: number; movers: number; foreign: number; vertices: number; groundCells: number; gatherMs: number; roverError: number };
  readonly meter: { calls: number; triangles: number; lines: number; budget: { calls: number; triangles: number }; tier: string; frameMs: number; worstMs: number; fed: number; yielding: boolean };
  readonly bend: { wanted: boolean; flat: number; radius: number; ruler: boolean };
  /** `built`, `solid`: of `total`, as the ribbons show them (asked every frame, and in the turn of a rebuild's press). `lastFrames`, `lastBuilt`: the last rebuild, once the stream had nothing more waiting: the frames it worked and the cells it then held (0 until then). */
  readonly cells: { laid: boolean; reach: number; total: number; built: number; solid: number; here: [number, number]; rebuilds: number; lastReleased: number; lastFrames: number; lastBuilt: number };
  rebuild(): boolean;
  readonly post: { drawnBy: 'chain' | 'aside' | 'none'; available: boolean; programsAdded: number };
  readonly seed: { built: boolean; value: number; rock: number; rockFaces: number; plantTriangles: number };
  turn(steps?: number): number;
  /** What stands: meshes and triangles of the furniture and of the four things that are there to be looked at, the benches' own colliders, the pads. */
  readonly counts: { meshes: number; triangles: number; colliders: number; interactables: number };
  /** What was shed on this tier (plan.ts SHED). */
  readonly shed: { toys: boolean; board: boolean; gate: boolean };
  readonly store: { told: boolean; tried: string[] };
  /** `WORKSHOP_CALL.due`: a visitor asked for the workshop from another world and has not been pointed to it yet. */
  readonly call: boolean;
}

export interface Workshop extends System {
  readonly debug: WorkshopDebug;
  /** How many Ushers stand by it. */
  readonly ushers: number;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

/** The workshop. `breath` is the slice point between its pieces (the site's own), told what comes next so that the loader can time each. */
export async function createWorkshop(ctx: GameContext, folk: Beings | null, breath: (label?: string) => Promise<void>): Promise<Workshop> {
  const place = WORKSHOP_GROUND;
  const world = WORLDS[WORLD];
  const terrain = ctx.terrain;
  const still = ctx.reducedMotion;
  const detail = ctx.quality.settings.detail;
  const shed = { toys: detail < SHED.toys, board: detail < SHED.board, gate: detail < SHED.gate };

  /* ------------------------------------------------------------- the plan */
  // The bearing that points straight out of the world from the yard's middle, in the frame of whoever drives in.
  const awayX = place.x - world.center[0];
  const awayZ = place.z - world.center[1];
  const sin = Math.sin(place.heading);
  const cos = Math.cos(place.heading);
  const outward = Math.atan2(cos * awayX - sin * awayZ, -sin * awayX - cos * awayZ);
  const layout = layoutOf(outward);
  // Two pads on one spot change places under a parked rover: a breach leaves the place out.
  const least = checkPads(layout.pads);
  const groundY = terrain.heightAt(place.x, place.z);

  const poseOf = (across: number, along: number, faceAcross: number, faceAlong: number): Pose => {
    const { x, z } = spotOf(place, across, along);
    const face = spotOf(place, faceAcross, faceAlong);
    return { x, y: terrain.heightAt(x, z), z, yaw: headingTo(x, z, face.x, face.z) };
  };
  const benchPose = {} as Record<BenchId, Pose>;
  for (const id of BENCH_ORDER) {
    const spot = layout.benches[id];
    benchPose[id] = poseOf(spot.across, spot.along, spot.faceAcross, spot.faceAlong);
  }
  const padAt = {} as Record<PadId, THREE.Vector3>;
  for (const id of PAD_ORDER) {
    const { x, z } = spotOf(place, layout.pads[id].across, layout.pads[id].along);
    padAt[id] = new THREE.Vector3(x, terrain.heightAt(x, z), z);
  }
  // By the gate: the board to the right of whoever arrives, turned to meet them; the mast across the way in; a lamp post either side.
  const boardAt = ringSpot(place, GATE.board.ring, GATE.board.angle);
  const boardPose: Pose = { ...boardAt, y: terrain.heightAt(boardAt.x, boardAt.z), yaw: headingTo(boardAt.x, boardAt.z, place.gate.x, place.gate.z) };
  const mastAt = ringSpot(place, GATE.mast.ring, GATE.mast.angle);
  const lampPose = [-1, 1].map((side): Pose => {
    const { x, z } = spotOf(place, side * GATE.lamps.across, -GATE.lamps.short);
    return { x, y: terrain.heightAt(x, z), z, yaw: place.heading };
  });
  // The breaker's box stands at the end of the board that is nearer its pad.
  const boxPose = ((): Pose => {
    const reach = BOARD.width / 2 + 0.55;
    const ends = [-1, 1].map((side) => ({ x: boardPose.x + side * Math.cos(boardPose.yaw) * reach, z: boardPose.z - side * Math.sin(boardPose.yaw) * reach }));
    const pad = padAt.breaker;
    const near = Math.hypot(ends[0].x - pad.x, ends[0].z - pad.z) <= Math.hypot(ends[1].x - pad.x, ends[1].z - pad.z) ? ends[0] : ends[1];
    return { x: near.x, y: terrain.heightAt(near.x, near.z), z: near.z, yaw: headingTo(near.x, near.z, pad.x, pad.z) };
  })();

  /* -------------------------------------------------------- what stands */
  // The furniture, which stays solid whatever is thrown; and the four things that are there to be looked at, which go to lines with the world.
  const props = createPropSet(ctx, 'ceres-workshop');
  const shown = createPropSet(ctx, 'ceres-workshop-shown');
  const furniture = props.group;

  /** The last frame went through the post chain: there is a glow to stand aside. */
  let glowAvailable = postDrawnBy() !== 'none';
  /** Where the cells' ribbons end, metres from the world's centre: where the ground begins to come level. */
  const ribbonReach = world.radius + EDGE.blendFrom;

  const breaker = createBreaker(ctx, place, groundY, (id) => undo(id));
  const levers = breaker.levers;
  const tried = (): number => breaker.tried.size;

  // What the screens print: each bench's card as it reads before anything is thrown or grown.
  const cards: Record<BenchId, CardData> = {
    frame: frameCard(ctx),
    seed: seedCard(null),
    shapes: shapesCard(ctx, -1),
    wire: wireCard(),
    meter: meterCard(ctx.quality.settings.tier),
    bend: bendCard(),
    cells: cellsCard(ribbonReach),
    post: glowCard(true),
  };
  const benches = await createBenches(
    ctx,
    furniture,
    {
      benches: benchPose,
      lamps: lampPose,
      breaker: boxPose,
      cards,
      easel: shed.board ? frameCard(ctx) : null,
      gate: shed.gate ? { at: boardPose, card: gateCard(ctx, tried(), false), ...BOARD } : null,
      mapSide: 2 * Math.ceil(world.radius / ctx.stream.cell),
    },
    breath,
  );
  const footprints = [...benches.footprints];
  await breath('ceres:workshop boards');

  // The gate board: the owner's own card of the project this site is, and the count under it.
  let board: Billboard | null = null;
  if (!shed.gate) {
    board = makeBillboard({ ...BOARD, color: COPPER, card: gateCard(ctx, tried()) });
    props.place(board, { x: boardPose.x, z: boardPose.z, heading: boardPose.yaw });
  }
  footprints.push([boardPose.x, boardPose.z, 2.1]);
  // The mast: what shows of the place from the landing, and what every pointer names. Never shed.
  props.place(makeMast({ height: GATE.mast.height, color: COPPER }), mastAt);
  footprints.push([mastAt.x, mastAt.z, 1.8]);
  // The frame's board on its easel: the eight lines of one frame, too many for a bench's screen.
  let panel: TextPanel | null = null;
  if (!shed.board) {
    panel = makeTextPanel(frameCard(ctx), { width: EASEL.width, height: EASEL.height, accent: COPPER, resolution: detail >= 0.9 ? 1024 : 768 });
    benches.easel.decompose(_at, _turn, _size);
    panel.object.position.copy(_at).add(_size.set(0, 0, -0.012).applyQuaternion(_turn));
    panel.object.quaternion.copy(_turn);
    panel.object.name = 'ceres-workshop-frame-board';
    furniture.add(panel.object);
  }
  await breath('ceres:workshop pads');

  /* ------------------------------------------------------------ the pads */
  const row = props.add(makeBeaconPadRow(PAD_ORDER.map((id) => padAt[id]), { radius: YARD.padRadius, color: COPPER }));
  const items = {} as Record<PadId, Interactable>;
  let onBend = false;
  PAD_ORDER.forEach((id, index) => {
    items[id] = {
      id: `${place.site}:${id}`,
      position: padAt[id],
      radius: YARD.reach,
      prompt: '',
      onFocus: () => {
        row.setActive(index, true);
        if (id === 'bend') {
          onBend = true;
          // The ruler is there before the lever is thrown: the BEFORE is seen first.
          ruler.build();
        }
      },
      onBlur: () => {
        row.setActive(index, false);
        if (id === 'bend') onBend = false;
      },
    };
  });

  // The instruments on the meters' backboard: dark until its lever is thrown, still drawn.
  const meter = createMeter(ctx, furniture, benches.light, benches.frame('meter'), () => wire.stats.flagged > 0, () => postDrawnBy() === 'aside');

  // The sandbox in the middle: things to push while the shapes are on. Either side of the straight way through, clear of every pad's disc.
  const toys: DynamicHandle[] = [];
  if (!shed.toys) {
    toys.push(shown.spawn(makeCrate({ size: 'medium', tone: 'orange' }), { ...spotOf(place, -2.2, 1), heading: place.heading + 0.5 }));
    toys.push(shown.spawn(makeBall({ radius: 0.5, color: COPPER }), spotOf(place, 2, -1.2)));
  }
  await breath('ceres:workshop paint');

  // The furniture's own paint, handed to its kit props; and every material it draws with, which the wireframe never flags.
  adoptPaint(furniture, benches.paint);
  const kept = keptMaterials(furniture);

  /* ---------------------------------------------- what the levers switch */
  const wire = createWire(ctx, furniture, kept);
  const shapes = createShapes(ctx, place, groundY, furniture, () => toys);
  const cells = createCells(ctx, furniture, benches.light, benches);
  const ruler = createRuler(ctx, furniture, benches.light, padAt.bend);
  const seed = createSeed(ctx, shown, benches.rock, benches.plant, benches.specimenYaw);
  /** The one line material and its hidden object: made by the warm-up with the collider lines. */
  let lines: Lines | null = null;

  /** A bench's card as it reads now: made from the code and from what is thrown, gathered and grown. */
  const cardOf = (id: BenchId): CardData => {
    switch (id) {
      case 'wire':
        return wireCard();
      case 'shapes':
        return shapesCard(ctx, shapes.inReach);
      case 'meter':
        return meterCard(ctx.quality.settings.tier);
      case 'bend':
        return bendCard();
      case 'cells':
        return cellsCard(ribbonReach);
      case 'post':
        return glowCard(glowAvailable);
      case 'seed':
        return seedCard(seed.facts);
      case 'frame':
        return frameCard(ctx);
    }
  };

  /** Take back what a lever that was on had done. The bend and the glow are claims the core asks: nothing to take back. */
  function undo(id: LeverId): void {
    if (id === 'wire') wire.set(false);
    else if (id === 'shapes') shapes.show(false);
    else if (id === 'cells') cells.show(false);
    else if (id === 'meter') meter.set(false);
  }

  // The two effects the core holds: off outside the yard by construction. The glow stands aside only once its lever is THROWN: while it
  // waits for its part of the warm-up the chain goes on drawing, so nothing is first drawn to the canvas before it was compiled for it.
  // (The bend waits for nothing: it is thrown the moment it is on.)
  const releaseFlat = claimFlat(WORLD, () => levers.bend.on && breaker.inPlace());
  const releaseAside = claimPostAside(WORLD, () => levers.post.state === 'thrown' && breaker.inPlace());

  /* --------------------------------------------------------- the warm-up */
  const tasks: WarmTask[] = [];
  const done: Record<WarmOwner, number> = { wire: 0, shapes: 0, meter: 0, bend: 0, cells: 0, post: 0, seed: 0 };
  /** The lever that waits: its part goes first. */
  let front: LeverId | null = null;
  /** A job is running; the stage it runs, or the stage the warm-up waits in. */
  let working = false;
  let stage: '' | WarmStage | 'link' = '';
  /** The parts are queued; the programs are. */
  let started = false;
  let programsQueued = false;
  /** A lever that needs programs was thrown: where the browser cannot link in the background, that is what starts them. */
  let asked = false;
  /** The picture has been walked for the wireframe since the programs were last queued. */
  let walked = false;
  let parallel = ctx.renderer.extensions.has('KHR_parallel_shader_compile');
  let steps = 0;
  let worstMs = 0;
  let faulted = false;

  const held = (task: WarmTask): boolean => task.stage !== 'parts' && !parallel && !asked;
  /** Is a piece of `owner`'s part still to be acquired? (Its first use and its indices wait for that.) */
  const acquiring = (owner: WarmOwner): boolean => {
    for (let i = 0; i < tasks.length; i++) if (tasks[i].owner === owner && tasks[i].stage === 'wire') return true;
    return false;
  };
  const left = (owner: WarmOwner): number => {
    let count = 0;
    for (let i = 0; i < tasks.length; i++) if (tasks[i].owner === owner) count++;
    return count;
  };
  /** The piece to run next: the waiting lever's first, then by stage; -1 where nothing can run now. */
  function pick(): number {
    let best = -1;
    let bestRank = Infinity;
    for (let i = 0; i < tasks.length; i++) {
      const task = tasks[i];
      if (held(task) || (task.ready !== undefined && !task.ready())) continue;
      const rank = (task.owner === front ? 0 : 10) + STAGE_RANK[task.stage];
      if (rank < bestRank) {
        bestRank = rank;
        best = i;
      }
    }
    return best;
  }
  /** One job: the pieces of one stage, one a step, for as long as that stage has the next piece. */
  function* work(of: WarmStage): Generator<void, void, void> {
    try {
      for (;;) {
        const at = pick();
        if (at < 0 || tasks[at].stage !== of) return;
        const task = tasks[at];
        tasks.splice(at, 1);
        const began = performance.now();
        try {
          task.run();
        } catch (err) {
          console.error(`[zemanister] ${place.site}: a piece of the warm-up failed (${of})`, err);
        }
        const ms = performance.now() - began;
        if (ms > worstMs) worstMs = ms;
        steps++;
        done[task.owner]++;
        yield;
      }
    } finally {
      working = false;
    }
  }
  /** Start a job for whatever can run next. From `update`, and from whoever queued something. */
  function pump(): void {
    if (working) return;
    const at = pick();
    if (at < 0) {
      // Nothing can run: done, held back, or waiting for a link.
      stage = tasks.length > 0 && !tasks.every(held) ? 'link' : '';
      return;
    }
    const next = tasks[at].stage;
    stage = next;
    working = true;
    void ctx.stream.run(work(next), { world: WORLD, priority, label: `${place.site} ${next}` });
  }
  /** Ahead of the cells while a lever waits for its part; after them otherwise. */
  const priority = (): number => (front !== null ? -1 : Infinity);

  // The pieces that renew themselves: each does one small piece and queues itself again while there is more.
  let layQueued = false;
  const layTask: WarmTask = {
    stage: 'parts',
    owner: 'cells',
    run() {
      layQueued = false;
      if (!cells.lay()) queueLay();
      else arm('cells');
    },
  };
  const queueLay = (): void => {
    if (layQueued || cells.laid) return;
    layQueued = true;
    tasks.push(layTask);
  };
  /** The outlines of the workshop's own crate and ball: one call of the physics each. */
  const moverTask: WarmTask = {
    stage: 'parts',
    owner: 'shapes',
    run() {
      if (!shapes.takeMover()) tasks.push(moverTask);
    },
  };
  let pairQueued = false;
  const pairTask: WarmTask = {
    stage: 'wire',
    owner: 'wire',
    run() {
      pairQueued = false;
      if (wire.acquirePair() > 0) queuePairs();
    },
  };
  const queuePairs = (): void => {
    if (pairQueued || wire.pairs === 0) return;
    pairQueued = true;
    tasks.push(pairTask);
  };
  const useQueued = new Set<WarmOwner>();
  const useTask = (owner: WarmOwner): WarmTask => ({
    stage: 'first use',
    owner,
    // Not before everything of this part is acquired and linked: a link is waited for, never worked through.
    ready: () => !acquiring(owner) && wire.unlinked(owner) === 0,
    run() {
      useQueued.delete(owner);
      wire.use(owner);
      if (wire.unused(owner) > 0) queueUse(owner);
    },
  });
  const useTasks: Partial<Record<WarmOwner, WarmTask>> = {};
  const queueUse = (owner: WarmOwner): void => {
    if (useQueued.has(owner)) return;
    useQueued.add(owner);
    tasks.push((useTasks[owner] ??= useTask(owner)));
  };
  let indexQueued = false;
  const indexTask: WarmTask = {
    stage: 'indices',
    owner: 'wire',
    // After the throwaway's own programs are linked and used: the index draws are made with them.
    ready: () => !acquiring('wire') && !useQueued.has('wire') && wire.ready('wire'),
    run() {
      indexQueued = false;
      if (wire.index() > 0) queueIndex();
    },
  };
  const queueIndex = (): void => {
    if (indexQueued || wire.geometries === 0) return;
    indexQueued = true;
    tasks.push(indexTask);
  };
  /** Whatever the walk of the picture has noted: its pairs, their first use, their indices. */
  const queueWire = (): void => {
    queuePairs();
    queueUse('wire');
    queueIndex();
  };
  /** The picture, a piece at a time, for the canvas: the visible children of the top scene but its lights, this world's by its own children. */
  const canvasRoots: THREE.Object3D[] = [];
  const canvasTask: WarmTask = {
    stage: 'wire',
    owner: 'post',
    run() {
      const root = canvasRoots.pop();
      if (root) wire.acquireCanvas(root, 'post');
      if (canvasRoots.length > 0) tasks.push(canvasTask);
      else queueUse('post');
    },
  };

  function queueParts(): void {
    if (!seed.built) {
      tasks.push({
        stage: 'parts',
        owner: 'seed',
        run() {
          seed.build();
          arm('seed');
        },
      });
    }
    if (!shapes.built) {
      tasks.push({
        stage: 'parts',
        owner: 'shapes',
        run() {
          lines ??= createLines(furniture);
          shapes.build(lines.material);
          if (!shapes.built) tasks.push(moverTask);
        },
      });
    }
    if (!ruler.built) tasks.push({ stage: 'parts', owner: 'bend', run: () => ruler.build() });
    queueLay();
  }

  function queuePrograms(): void {
    // The collider outlines' one program, on the hidden object made with them.
    tasks.push({
      stage: 'wire',
      owner: 'shapes',
      ready: () => lines !== null,
      run() {
        if (lines) wire.acquire(lines.material, lines.probe, 'shapes');
        queueUse('shapes');
      },
    });
    // The wireframe: the throwaway's own programs, then the walk of the picture and what it notes.
    tasks.push({
      stage: 'wire',
      owner: 'wire',
      run() {
        wire.acquireOwn();
        wire.collect();
        walked = true;
        queueWire();
      },
    });
    // The glow: the picture compiled once for the canvas, in case a program is keyed differently there. Only where a chain draws it now.
    if (postDrawnBy() === 'chain') {
      // `ctx.scene` is this place's own group: this world's root is its ancestor that hangs from the top scene itself.
      let top: THREE.Object3D = ctx.scene;
      let under: THREE.Object3D = ctx.scene;
      while (top.parent) {
        under = top;
        top = top.parent;
      }
      canvasRoots.length = 0;
      for (const child of top.children) {
        // No light is a piece: three adds a piece's lights to the scene's own, so a light compiled as one is counted twice among them.
        if (!child.visible || (child as THREE.Light).isLight === true) continue;
        if (child === under) {
          for (const each of child.children) if (each.visible) canvasRoots.push(each);
        } else {
          canvasRoots.push(child);
        }
      }
      if (canvasRoots.length > 0) tasks.push(canvasTask);
    }
  }

  /** Begin the warm-up, or take it up where a change of tier left it. */
  function start(): void {
    if (!started) {
      started = true;
      queueParts();
    }
    if (!programsQueued) {
      programsQueued = true;
      queuePrograms();
    }
    pump();
  }

  /** A change of tier changes every lit program: what was warmed is forgotten. What was built stays. */
  function forget(): void {
    for (let i = tasks.length - 1; i >= 0; i--) if (tasks[i].stage !== 'parts') tasks.splice(i, 1);
    pairQueued = indexQueued = false;
    useQueued.clear();
    canvasRoots.length = 0;
    wire.forget();
    // A waiting lever's prompt counts the pieces of the warm-up to come, not those of the one forgotten (the cells' reads its own count).
    done.wire = done.shapes = done.post = 0;
    programsQueued = false;
    asked = false;
    walked = false;
    wireWarm = false;
    // Idle again until a visitor is in the yard: what stands and what was built is not made twice.
    started = tasks.length > 0;
  }

  const warmState = (): 'idle' | 'running' | 'done' => {
    if (!started) return 'idle';
    if (working) return 'running';
    if (tasks.length === 0) return programsQueued && wire.linking === 0 ? 'done' : 'running';
    return tasks.every(held) ? 'idle' : 'running';
  };

  /**
   * The picture as it was first walked is warm for the wireframe: every pair acquired, linked
   * and used once, every index drawn. From then on the lever is thrown at once; what comes into
   * the picture later is warmed behind the lines (it is flagged after), not behind the lamp.
   */
  let wireWarm = false;
  const settle = (): void => {
    if (!wireWarm && walked && left('wire') === 0 && wire.pairs === 0 && wire.geometries === 0 && wire.ready('wire')) wireWarm = true;
  };

  /** Everything a lever needs before it may be thrown is made, linked, used once. */
  function leverReady(id: LeverId): boolean {
    if (id === 'meter' || id === 'bend') return true;
    if (id === 'cells') return cells.laid;
    if (id === 'wire') return wireWarm;
    if (!programsQueued || left(id) > 0 || !wire.ready(id)) return false;
    return id !== 'shapes' || shapes.built;
  }

  /* ------------------------------------------------- the pads' offers */
  const openPage = (): void => ctx.events.emit('ui:page');
  const say = (text: string): void => ctx.events.emit('ui:notice', { text });
  const refuse = (text: string): void => {
    ctx.audio?.play('buzzer', { volume: 0.5 });
    say(text);
  };
  /** A lever thrown: two rising notes; put back: two falling. */
  const sound = (on: boolean): void => {
    ctx.audio?.play('latch', { volume: 0.7 });
    ctx.audio?.tone(on ? 11 : 13, { voice: 'pluck', volume: 0.5 });
    ctx.audio?.tone(on ? 13 : 11, { voice: 'pluck', volume: 0.5, delay: 0.12 });
  };

  /** Give a pad what it offers now, and show it again if the rover is on it. */
  function arm(id: PadId): void {
    const item = items[id];
    item.href = undefined;
    if (id === 'rebuild') {
      item.card = rebuildCard();
      item.prompt = PROMPT.rebuild;
      item.onActivate = () => void rebuild();
    } else if (id === 'breaker') {
      item.card = breakerCard(tried());
      item.prompt = PROMPT.breaker;
      item.onActivate = reset;
    } else if (id === 'seed') {
      item.card = cardOf('seed');
      item.prompt = PROMPT.seed;
      item.onActivate = () => void turn(1);
    } else if (id === 'frame') {
      // It reads; and opens the project's first link if the owner has given it one, else the written page.
      const link = projectOf(ctx)?.links[0];
      item.card = cardOf('frame');
      item.prompt = link ? link.label : PROMPT.read;
      item.href = link?.href;
      item.onActivate = link ? undefined : openPage;
    } else {
      const lever = levers[id];
      item.card = cardOf(id);
      item.prompt = lever.state === 'unavailable' ? PROMPT.noGlow : lever.state === 'warming' ? waitingPrompt(id) : lever.on ? LEVERS[id].off : LEVERS[id].on;
      item.onActivate = () => void flip(id);
    }
    // What the HUD shows is the pad as it read when the rover came onto it: show it again, as it reads now.
    if (ctx.interactions.focused === item) ctx.events.emit('interact:focus', { item });
  }

  const waitingPrompt = (id: LeverId): string => (id === 'cells' ? warmingPrompt(id, cells.done, cells.total) : warmingPrompt(id, done[id], done[id] + left(id) + (id === 'wire' ? wire.pairs : 0)));

  /** What was tried has changed: the count on the gate board and on the breaker's card. */
  function recount(): void {
    board?.setCard(gateCard(ctx, tried()));
    arm('breaker');
  }

  /** A lever is where its part of the warm-up let it come: it does what it does. */
  function engage(id: LeverId): void {
    const lever = levers[id];
    lever.state = 'thrown';
    lever.why = '';
    if (front === id) front = null;
    if (id === 'wire') wire.set(true);
    else if (id === 'shapes') shapes.show(true);
    else if (id === 'cells') cells.show(true);
    else if (id === 'meter') meter.set(true);
    else if (id === 'bend') ruler.build();
    say(LEVERS[id].thrown);
    arm(id);
  }

  /** What a lever's pad does. False where it is refused. */
  function flip(id: LeverId, want?: boolean): boolean {
    const lever = levers[id];
    const next = want ?? !lever.on;
    if (next === lever.on) return true;
    if (!next) {
      lever.on = false;
      lever.state = 'normal';
      lever.why = '';
      if (front === id) front = null;
      undo(id);
      sound(false);
      say(LEVERS[id].back);
      arm(id);
      return true;
    }
    const no = breaker.refusal() || (id === 'post' && !glowAvailable ? REFUSED.glow : '');
    if (no !== '' || !(lever.leash === 'yard' ? breaker.inPlace() : breaker.atLarge())) {
      refuse(no !== '' ? no : REFUSED.busy);
      return false;
    }
    lever.on = true;
    if (breaker.note(id)) recount();
    sound(true);
    // Its part of the warm-up goes first; where nothing is warmed on approach, this is what starts it.
    if (id === 'wire' || id === 'shapes' || id === 'post') asked = true;
    front = id;
    start();
    // What has come into the picture since it was last walked is warmed before the flags are set, not in the frame of the throw.
    if (id === 'wire' && walked) {
      settle();
      wire.collect();
      queueWire();
      pump();
    }
    if (leverReady(id)) {
      engage(id);
    } else {
      lever.state = 'warming';
      lever.why = id === 'cells' ? 'its ribbons are being laid' : 'its programs are being linked';
      arm(id);
    }
    return true;
  }

  /** Put back everything that is on, or the yard's four: they fall with one sound. Returns those that fell (the breaker's one list: read it, do not keep it). */
  function trip(reason: string, which: 'all' | 'yard' = 'all'): readonly LeverId[] {
    const fell = breaker.trip(reason, which);
    // Whatever is asked of the picture is taken back with them (the update says it again while it holds).
    ctx.state.inspecting = false;
    if (fell.length === 0) return fell;
    if (front !== null && !levers[front].on) front = null;
    for (const id of fell) arm(id);
    ctx.audio?.play('hatch', { volume: 0.6 });
    return fell;
  }

  /** The breaker's pad: everything back, and the crate and the ball sent home. */
  function reset(): void {
    if (trip('breaker').length === 0) ctx.audio?.play('hatch', { volume: 0.6 });
    shown.reset();
    say(ALL_BACK);
  }

  /** The seed dial. */
  let knobAt = 0;
  let knobTo = 0;
  function turn(count: number): number {
    const value = seed.turn(count);
    knobTo += (Math.PI / 6) * count;
    if (breaker.note('seed')) recount();
    ctx.audio?.play('ping', { volume: 0.7 });
    if (seed.facts) say(seedNotice(seed.facts));
    arm('seed');
    return value;
  }

  /** "Release and rebuild". (`ended`: the rebuilds whose end has been said.) */
  let pressed = 0;
  let ended = 0;
  function rebuild(): boolean {
    const no = breaker.refusal() || cells.rebuild();
    if (no !== '') {
      refuse(no);
      return false;
    }
    pressed = 1;
    ctx.audio?.play('latch', { volume: 0.7 });
    say(rebuildNotice(cells.stats.lastReleased));
    return true;
  }

  for (const id of PAD_ORDER) {
    arm(id);
    ctx.interactions.add(items[id]);
  }

  /* -------------------------------------------------------- the listeners */
  const offs = [
    // Events are synchronous: the flags are back before another world is drawn.
    ctx.events.on('world:change', () => void trip('world')),
    ctx.events.on('rover:travel', () => void trip('travel')),
    ctx.events.on('rover:respawn', () => {
      // The reset control and every recall: the way to put the carried two back from anywhere on the world.
      if (trip('respawn').length > 0 && ctx.worlds.current.id === WORLD) say(ALL_BACK);
    }),
    ctx.events.on('rover:teleport', () => {
      if (!breaker.inPlace()) trip('teleport', 'yard');
    }),
    ctx.events.on('cine:begin', () => void trip('cine')),
    ctx.events.on('ui:transit', ({ active }) => {
      if (active) trip('transit');
    }),
    ctx.events.on('flight:phase', () => void trip('flight')),
    ctx.events.on('flight:trip', ({ active }) => {
      if (active) trip('flight');
    }),
    ctx.events.on('activity:countdown', () => void trip('run')),
    ctx.events.on('activity:start', () => void trip('run')),
    ctx.events.on('rover:weightless', ({ active }) => {
      if (active) trip('weightless');
    }),
    ctx.events.on('quality:change', () => {
      trip('quality');
      forget();
      // The meters' card names the tier in force and its budget.
      arm('meter');
    }),
    // What was tried goes with the records (the test the project yard uses for "cleared").
    ctx.events.on('activity:records', () => {
      if (!ctx.activities.defs.every((def) => ctx.activities.record(def.id).plays === 0)) return;
      if (breaker.tried.size === 0) return;
      breaker.clear();
      recount();
    }),
  ];
  await breath('ceres:workshop ushers');

  /* ------------------------------------------------------------ the Ushers */
  const middle: readonly [number, number] = [place.x, place.z];
  const spots: SpotDef[] = [
    // One across the way in from the board, to meet whoever arrives.
    { ...ringSpot(place, 9.8, -(Math.PI - 0.28)), kind: 'idle', faceAt: [place.gate.x, place.gate.z] },
    // In the gaps between benches, off the pads: looking the round of them over, or one bench.
    { ...ringSpot(place, YARD.ring + 0.3, 0), kind: 'gaze', faceAt: middle },
    { ...ringSpot(place, YARD.ring + 0.3, -67 * DEG), kind: 'tend', faceAt: [benchPose.shapes.x, benchPose.shapes.z] },
    { ...ringSpot(place, YARD.ring + 0.3, -33.5 * DEG), kind: 'tend', faceAt: [benchPose.wire.x, benchPose.wire.z] },
    // Somewhere to sit down, between the cells' bench and the glow's.
    { ...ringSpot(place, 10.6, 112.5 * DEG), kind: 'rest', faceAt: middle },
  ];
  let band: Band | null = standUshers(ctx, folk, place, { spots, footprints, seed: 6107 });

  /* ------------------------------------------------------------- the frame */
  let freeFor = 0;
  let stillFor = 0;
  let promptClock = 0;
  let lit = -1;

  function step(dt: number, elapsed: number): void {
    props.update(dt, elapsed);
    shown.update(dt, elapsed);
    band?.update(dt, elapsed);
    const rover = ctx.rover;
    const free = breaker.atLarge();
    const here = free && breaker.inPlace();

    // The two leashes.
    if (!free) {
      trip('not free');
    } else if (!here) {
      // The notice names what fell, and what goes on with the rover.
      const fell = trip('left the yard', 'yard');
      if (fell.length > 0) say(leavingNotice(fell, LEVER_ORDER.filter((id) => levers[id].on)));
    }

    // Where the place is: to a visitor who asked from another world, whatever was said before; else once per browser, its seconds
    // counted from the start of the visit (behind the start screen the game runs on, and a notice sent there reaches nobody).
    if (free) {
      if (WORKSHOP_CALL.due) {
        WORKSHOP_CALL.due = false;
        breaker.tell();
        say(POINT);
      } else if (!breaker.told && ctx.state.started) {
        freeFor += dt;
        if (freeFor >= YARD.tell) {
          breaker.tell();
          say(TELL);
        }
      }
    }

    // The warm-up: for a visitor who is in the yard, not for one who drives through.
    if (!programsQueued) {
      const near = free && rover !== undefined && Math.hypot(rover.position.x - place.x, rover.position.z - place.z) <= place.radius && Math.abs(rover.speed) < YARD.stillSpeed;
      stillFor = near ? stillFor + dt : 0;
      if (stillFor >= YARD.stillSeconds) start();
    }
    pump();

    // The glow can be stood aside only where a chain draws the frame.
    const available = postDrawnBy() !== 'none';
    if (available !== glowAvailable || (!levers.post.on && (levers.post.state === 'unavailable') === available)) {
      glowAvailable = available;
      if (!levers.post.on) levers.post.state = available ? 'normal' : 'unavailable';
      levers.post.why = available || levers.post.on ? '' : 'no glow on this tier';
      arm('post');
    }

    // What has come into the picture since the wireframe was thrown is warmed, and flagged after.
    if (wire.tick(dt)) queueWire();
    settle();

    // The levers: where each arm is, how lit each lamp is; a waiting one is thrown when its part is done.
    promptClock += dt;
    const refresh = promptClock >= PROMPT_EVERY;
    if (refresh) promptClock = 0;
    let any = false;
    for (const id of LEVER_ORDER) {
      const lever = levers[id];
      if (lever.on) any = true;
      if (lever.state === 'warming') {
        if (leverReady(id)) engage(id);
        // How far its part has come: written to the pad without showing it anew (every showing is heard); it reads so when the rover next comes onto it.
        else if (refresh) items[id].prompt = waitingPrompt(id);
      }
      const to = lever.state === 'thrown' ? 1 : lever.state === 'warming' ? 0 : -1;
      if (lever.swing !== to) {
        const by = still ? 2 : (2 * dt) / SWITCH.throwSeconds;
        lever.swing = to > lever.swing ? Math.min(to, lever.swing + by) : Math.max(to, lever.swing - by);
        benches.lever(id, lever.swing);
      }
      if (lever.state === 'warming') {
        // A waiting lamp pulses; with reduced motion it stands half lit.
        lever.lamp = still ? 0.55 : 0.55 + 0.35 * Math.sin(elapsed * SWITCH.pulse * Math.PI * 2);
      } else {
        const glow = lever.state === 'thrown' ? 1 : 0;
        const by = still ? 1 : dt / SWITCH.lampSeconds;
        lever.lamp = glow > lever.lamp ? Math.min(glow, lever.lamp + by) : Math.max(glow, lever.lamp - by);
      }
      benches.lamp(id, lever.lamp);
    }
    // The frame's lamp is always lit (it is a board); the dial's once it has been turned; the breaker's while anything is on.
    const glowing = (any ? 4 : 0) + (breaker.tried.has('seed') ? 2 : 0) + 1;
    if (glowing !== lit) {
      lit = glowing;
      benches.lamp('frame', 1);
      benches.lamp('seed', breaker.tried.has('seed') ? 1 : 0);
      benches.lamp('breaker', any ? 1 : 0);
    }

    shapes.update(dt);
    cells.update(dt);
    // On Ceres a rebuild is over in a frame or two, too quick to watch: its end is said, with what was counted of it (cells.ts).
    if (ended !== cells.stats.rebuilds && cells.stats.lastFrames > 0) {
      ended = cells.stats.rebuilds;
      say(rebuiltNotice(cells.stats.lastReleased, cells.stats.lastBuilt, cells.stats.lastFrames));
    }
    meter.update(dt);
    seed.update(dt);
    ruler.update(onBend && here, levers.bend.on && here);

    // The dial's knob turns to where it was set; the rebuild's plunger comes back up.
    if (knobAt !== knobTo) {
      knobAt = still ? knobTo : knobAt + (knobTo - knobAt) * Math.min(1, dt * 10);
      if (Math.abs(knobTo - knobAt) < 0.002) knobAt = knobTo;
      benches.knob(knobAt);
    }
    if (pressed > 0) {
      pressed = still ? 0 : Math.max(0, pressed - dt * 3);
      benches.plunger(pressed);
    }

    // Frames that show the engine's own workings say nothing about the machine (GameState.inspecting).
    ctx.state.inspecting = here && (levers.wire.on || levers.shapes.on || levers.bend.on || levers.post.on || cells.rebuilding);
    benches.flush();
  }

  /* --------------------------------------------------------------- debug */
  const padHeading = (id: PadId): number => {
    const pad = padAt[id];
    if (id === 'bend') return headingTo(pad.x, pad.z, pad.x + awayX, pad.z + awayZ);
    const to = id === 'rebuild' ? benchPose.cells : id === 'breaker' ? boxPose : benchPose[id];
    return headingTo(pad.x, pad.z, to.x, to.z);
  };
  const debug: WorkshopDebug = {
    place: { x: place.x, z: place.z, radius: place.radius, leave: YARD.leave },
    get inPlace() {
      return breaker.inPlace();
    },
    get atLarge() {
      return breaker.atLarge();
    },
    get spots() {
      const out = {} as WorkshopDebug['spots'];
      for (const id of PAD_ORDER) out[id] = { x: padAt[id].x, z: padAt[id].z, heading: padHeading(id), interactable: items[id].id };
      return out;
    },
    pads: { least, rule: YARD.gap },
    gate: { x: place.gate.x, z: place.gate.z, heading: place.heading, lamps: lampPose.map(({ x, z }) => ({ x, z })) },
    get levers() {
      const out = {} as WorkshopDebug['levers'];
      for (const id of LEVER_ORDER) out[id] = { on: levers[id].on, leash: levers[id].leash, state: levers[id].state, why: levers[id].why };
      return out;
    },
    flip,
    trip: () => void trip('debug'),
    get trips() {
      return breaker.trips;
    },
    get lastTrip() {
      return breaker.lastTrip;
    },
    warm: {
      get state() {
        return warmState();
      },
      get stage() {
        return stage;
      },
      get parallel() {
        return parallel;
      },
      set parallel(value: boolean) {
        parallel = value;
      },
      get steps() {
        return steps;
      },
      get worstMs() {
        return worstMs;
      },
      get pending() {
        let waiting = wire.linking;
        for (let i = 0; i < tasks.length; i++) if (!held(tasks[i])) waiting++;
        return waiting + (working ? 1 : 0);
      },
      get programs() {
        return { ...wire.added };
      },
      start,
    },
    get wire() {
      return { ...wire.stats };
    },
    get solid() {
      return solidCheck(furniture);
    },
    get shapes() {
      return { ...shapes.stats };
    },
    get meter() {
      return { ...meter.stats, budget: { ...meter.stats.budget } };
    },
    get bend() {
      return { wanted: levers.bend.on && breaker.inPlace(), flat: edge.flat, radius: BEND[6], ruler: ruler.shown };
    },
    get cells() {
      const stats = cells.stats;
      return { ...stats, here: [stats.here[0], stats.here[1]] as [number, number] };
    },
    rebuild,
    get post() {
      return { drawnBy: postDrawnBy(), available: glowAvailable, programsAdded: wire.added.post };
    },
    get seed() {
      const facts = seed.facts;
      return { built: seed.built, value: facts?.seed ?? 0, rock: facts?.rock ?? 0, rockFaces: facts?.rockFaces ?? 0, plantTriangles: facts?.plantTriangles ?? 0 };
    },
    turn: (count = 1) => turn(count),
    get counts() {
      let meshes = 0;
      let triangles = 0;
      for (const root of [furniture, shown.group]) {
        root.traverse((node) => {
          const mesh = node as THREE.Mesh;
          if (!mesh.isMesh || !mesh.geometry) return;
          meshes++;
          const index = mesh.geometry.getIndex();
          triangles += (index ? index.count : (mesh.geometry.getAttribute('position')?.count ?? 0)) / 3;
        });
      }
      return { meshes, triangles: Math.round(triangles), colliders: benches.colliders, interactables: PAD_ORDER.length };
    },
    shed,
    get store() {
      return { told: breaker.told, tried: [...breaker.tried] };
    },
    get call() {
      return WORKSHOP_CALL.due;
    },
  };

  return {
    debug,
    get ushers() {
      return band ? band.stats.members : 0;
    },
    update(dt, elapsed) {
      try {
        step(dt, elapsed);
      } catch (err) {
        // A fault trips the breaker: the system never throws, so it is never left out and its leave test never stops.
        if (!faulted) {
          faulted = true;
          console.error(`[zemanister] ${place.site}: its update failed; everything is put back`, err);
        }
        try {
          trip('fault');
        } catch {
          /* nothing more can be put back */
        }
      }
    },
    dispose() {
      trip('dispose');
      ctx.state.inspecting = false;
      releaseFlat();
      releaseAside();
      for (const off of offs) off();
      offs.length = 0;
      tasks.length = 0;
      for (const id of PAD_ORDER) ctx.interactions.remove(items[id].id);
      band?.dispose();
      band = null;
      wire.dispose();
      shapes.dispose();
      lines?.dispose();
      lines = null;
      cells.dispose();
      ruler.dispose();
      seed.dispose();
      meter.dispose();
      if (panel) {
        panel.object.removeFromParent();
        panel.dispose();
        panel = null;
      }
      benches.dispose();
      shown.dispose();
      props.dispose();
    },
  };
}
