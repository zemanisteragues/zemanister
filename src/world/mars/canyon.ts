/**
 * SPLIT CANYON and its timed run.
 *
 * The run ("Canyon run", `canyon.run`) starts under the gantry at the trailhead, dives down the
 * east mouth into the canyon, threads its floor (two rock falls, a natural arch, a squeeze, a
 * ledge to jump, two boost refills), climbs out of the west mouth and races over open ground
 * to the gate at the edge of Touchdown Base. Seven checkpoints must be passed in order; the
 * clock is the result. The best run is replayed as a ghost and its checkpoint times are on the
 * board at the trailhead.
 *
 * The shape of the course is in canyon/course.ts (everything is placed in metres along the
 * 'canyon-run' road and metres to its right); this file stands things on it and runs the runs.
 * The canyon itself is the terrain's: nothing here moves the ground.
 */
import * as THREE from 'three';
import { formatResult } from '../../core/activities';
import {
  breakHandle,
  createPropSet,
  headingTo,
  makeBarrier,
  makeBeaconPad,
  makeBoulders,
  makeCone,
  makeLampPost,
  makeRock,
  makeSignpost,
  type Placement,
  type PropLike,
} from '../props';
import { makeLabel } from '../text';
import type {
  ActivityDef,
  AudioSystem,
  BreakableHandle,
  CardData,
  GameContext,
  Interactable,
  Medal,
  RoverSystem,
  SfxName,
  System,
} from '../../types';
import { makeRunBoard, type RunResult } from './canyon/board';
import {
  ARCH_HALF,
  AT,
  FINISH_REACH,
  GATES,
  HAS_COURSE,
  JUMP,
  SAMPLES,
  SQUEEZE_HALF,
  ZONE,
  across,
  along,
  headingOf,
  lineAt,
  locate,
  poseAt,
  samplePoint,
  type Fix,
  type Line,
  type Pose,
} from './canyon/course';
import { BOARD, GANTRY, GroundPaint, boardStand, gantry, inFrame, lookout, shelter } from './canyon/furniture';
import { RunRecorder, clearMemory, loadMemory, poseGhost, saveMemory, type CanyonMemory } from './canyon/ghost';
import { BoostPads, GATE_LINES, GateLights, Pools, lantern, studs, taper } from './canyon/lights';
import { MARS_TONES, MARS_TONES_PALE, lintel, reachOf, strata, type Outline } from './canyon/rocks';
import { Site, TINT } from './canyon/site';

const ACTIVITY = 'canyon.run';
/**
 * Gold, silver, bronze in seconds, set from scripted runs of the finished course (a pursuit
 * driver, rover as tuned for Mars: 14 m/s, 21.7 boosted). See the builder's report for the
 * times they were set from.
 */
const MEDALS: readonly [number, number, number] = [30, 34, 46];

/** The run is abandoned after this long at a standstill, or this long in all. */
const IDLE_SECONDS = 20;
const RUN_LIMIT = 300;
/** Seconds off the course before the run is cancelled. */
const OFF_SECONDS = 3;
/** Off the course: this far from the line, or (in the canyon) this share of the way up to the plain. */
const OFF_SIDE = 25;
const OFF_CLIMB = 0.62;
/** The canyon counts as one where the road lies this far below the plain. */
const CANYON_DEPTH = 2.5;
/** Metres back past the last checkpoint (or the start mark) that end the run. */
const BACK = 7;
/** Seconds the board shows the run just driven before it goes back to the record. */
const RESULT_SECONDS = 12;
/** A move of more than this between two looks at the rover is a teleport, not driving. */
const TELEPORT = 6;
/** Seconds the offer to go again stands after a run ends, and how far it reaches. */
const RETRY_SECONDS = 25;
const RETRY_REACH = 14;
const RETRY_REACH_FINISH = 38;

const NEXT_MEDAL: Record<Medal, Medal | null> = { bronze: 'silver', silver: 'gold', gold: null };

const GATE_STATUS: readonly string[] = GATES.map((_, i) => `Checkpoint ${i + 1} / ${GATES.length}`);
const MISSED_STATUS: readonly string[] = GATES.map((_, i) => `Missed checkpoint ${i + 1}: go back to the bright gate`);
const OFF_STATUS: readonly string[] = ['Off the course', 'Off the course: back on it within 1 s', 'Off the course: back on it within 2 s', 'Off the course: back on it within 3 s'];

export function createCanyon(ctx: GameContext): System {
  // No road, or no Mars under it: nothing to build on.
  if (!HAS_COURSE || !ctx.terrain || ctx.terrain.of('mars').world !== 'mars') return {};

  const detail = ctx.quality.settings.detail;
  const rich = detail >= 0.6;
  const still = ctx.reducedMotion;
  const color = ZONE.color;
  const gateCount = GATES.length;

  const props = createPropSet(ctx, 'canyon');
  const group = props.group;
  const site = new Site(ctx, group);
  const pose: Pose = { x: 0, z: 0, tx: 0, tz: 1 };
  const v = new THREE.Vector3();

  const def: ActivityDef = { id: ACTIVITY, zone: 'canyon', title: 'Canyon run', kind: 'time', medals: MEDALS, roaming: true };
  ctx.activities.register(def);

  /** Every prop of this place that can be knocked over: put back whenever a run starts. */
  const breakables: BreakableHandle[] = [];
  const keep = (prop: PropLike): void => {
    const handle = breakHandle(prop);
    if (handle) breakables.push(handle);
  };
  /** A placement on the course: `s` metres along it, `side` to the right, turned `turn` from the direction of travel. */
  const spot = (s: number, side: number, turn = 0, scale?: number): Placement => {
    poseAt(s, side, pose);
    return { x: pose.x, z: pose.z, heading: headingOf(pose.tx, pose.tz) + turn, scale };
  };
  /** A kit rock or pile that stands for good: placed (colliders), then merged into the stretch's mesh. */
  const rock = (s: number, prop: PropLike, at: Placement): void => {
    props.place(prop, at);
    site.bake(s, prop);
  };

  /* ------------------------------------------------------------ trailhead */

  const startFrame = gantry(site, AT.gantry, { lights: true });
  poseAt(AT.mark, 0, pose);
  const mark = { x: pose.x, z: pose.z, heading: headingOf(pose.tx, pose.tz) };
  const markLine: Line = lineAt(AT.mark);
  const finishLine: Line = lineAt(AT.finish);

  // The place's name on both faces of the start gantry: it is the arch a visitor arrives under.
  const title = makeLabel(ZONE.name.toUpperCase(), { height: 0.78, weight: 700, color: TINT.hull, letterSpacing: 0.1, fontSize: 112, maxSize: 1024 });
  const titleFit = Math.min(1, (GANTRY.postX * 2 - 2.2) / title.width);
  title.object.scale.setScalar(titleFit);
  inFrame(startFrame, 0, GANTRY.clearance + GANTRY.header / 2, 0.46, title.object.position);
  title.object.rotation.y = startFrame.heading + Math.PI;
  props.add(title);
  const titleBack = new THREE.Mesh(title.object.geometry, title.material);
  titleBack.scale.setScalar(titleFit);
  inFrame(startFrame, 0, GANTRY.clearance + GANTRY.header / 2, -0.46, titleBack.position);
  titleBack.rotation.y = startFrame.heading;
  group.add(titleBack);

  // Start lights, on the face the held rover looks at.
  const lampGeometry = new THREE.CylinderGeometry(0.3, 0.3, 0.1, rich ? 14 : 8);
  lampGeometry.rotateX(Math.PI / 2);
  const lampMaterial = new THREE.MeshBasicMaterial({ toneMapped: false });
  const lamps = new THREE.InstancedMesh(lampGeometry, lampMaterial, GANTRY.lights);
  lamps.name = 'canyon-start-lights';
  {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), startFrame.heading);
    const one = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < GANTRY.lights; i++) {
      // Seen from the mark the lights fill from left to right.
      inFrame(startFrame, (i - (GANTRY.lights - 1) / 2) * GANTRY.lightSpacing, GANTRY.lightY, 0.2, v);
      lamps.setMatrixAt(i, m.compose(v, q, one));
    }
    lamps.instanceMatrix.needsUpdate = true;
    lamps.computeBoundingSphere();
  }
  group.add(lamps);
  const lampColor = new THREE.Color();
  let litShown = -1;
  let tintShown = '';
  let levelShown = 0;
  /** `lit` lights in `tint`, the rest dark. */
  const setLamps = (lit: number, tint: string, level: number): void => {
    if (lit === litShown && tint === tintShown && level === levelShown) return;
    litShown = lit;
    tintShown = tint;
    levelShown = level;
    for (let i = 0; i < GANTRY.lights; i++) {
      if (i < lit) lampColor.set(tint).multiplyScalar(level);
      else lampColor.set(TINT.trimLight).multiplyScalar(0.55);
      lamps.setColorAt(i, lampColor);
    }
    if (lamps.instanceColor) lamps.instanceColor.needsUpdate = true;
  };
  setLamps(GANTRY.lights, color, 0.6);
  /** Seconds the lights still show green after a start. */
  let green = 0;

  // The results board, north of the gantry, turned to the start mark.
  const board = makeRunBoard(color, gateCount);
  const boardHeight = BOARD.width / board.aspect;
  poseAt(AT.gantry + 2.4, 9.4, pose);
  const boardFrame = boardStand(site, AT.gantry, pose.x, pose.z, headingTo(pose.x, pose.z, mark.x + 2.5, mark.z + 0.5), boardHeight);
  const screenGeometry = new THREE.PlaneGeometry(BOARD.width, boardHeight);
  const screenMaterial = new THREE.MeshBasicMaterial({ map: board.texture, toneMapped: false });
  const screen = new THREE.Mesh(screenGeometry, screenMaterial);
  screen.name = 'canyon-run-board';
  inFrame(boardFrame, 0, BOARD.bottom + boardHeight / 2, -0.03, screen.position);
  screen.rotation.y = boardFrame.heading + Math.PI;
  group.add(screen);

  // Shelter in the north-east of the disc, open towards the middle.
  {
    const x = ZONE.center[0] + 9.2;
    const z = ZONE.center[1] - 10.6;
    shelter(site, 0, x, z, headingTo(x, z, ZONE.center[0] + 1, ZONE.center[1] + 1));
  }

  // The lookout stands out over the south lip, a short drive along the rim.
  const LOOKOUT_S = 63;
  const deck = lookout(site, LOOKOUT_S, -1);

  // Fingerpost by the road in from the base.
  {
    const x = ZONE.center[0] - 4.6;
    const z = ZONE.center[1] + 11.4;
    poseAt(40, 0, pose);
    keep(
      props.place(
        makeSignpost({
          boards: [
            { text: 'Canyon run', direction: headingTo(x, z, startFrame.x, startFrame.z), color },
            { text: 'Lookout', direction: headingTo(x, z, deck.x, deck.z) },
            { text: 'Touchdown Base', direction: headingTo(x, z, ZONE.center[0] - 4, ZONE.center[1] + 60) },
          ],
        }),
        { x, z },
      ),
    );
  }

  // Lamps round the disc: one instanced row, each one breakable.
  const lampSpots: Placement[] = [
    { x: ZONE.center[0] + 13.6, z: ZONE.center[1] - 3.2 },
    { x: ZONE.center[0] + 6.4, z: ZONE.center[1] + 12.6 },
    { x: ZONE.center[0] - 13.2, z: ZONE.center[1] + 8.6 },
    { x: deck.x + Math.sin(deck.heading) * 5.4 + Math.cos(deck.heading) * 3.9, z: deck.z + Math.cos(deck.heading) * 5.4 - Math.sin(deck.heading) * 3.9 },
  ];
  breakables.push(...props.row(() => makeLampPost({ height: 4.2, color: TINT.lamp, halo: false, pool: false }), lampSpots).handles);

  // Cones mark the lane from the pad to the gantry and on to the road.
  const coneSpots: Placement[] = [];
  for (const side of [-1, 1]) {
    for (const s of [AT.mark - 2.6, AT.mark, AT.mark + 2.6]) coneSpots.push(spot(s, side * 3.5));
    coneSpots.push(spot(AT.gantry + 4.6, side * 4.5), spot(AT.gantry + 8, side * 4.0));
  }
  breakables.push(...props.row(() => makeCone({ color }), coneSpots).handles);

  // Rails funnel the edge of the disc into the mouth of the canyon.
  const railSpots: Placement[] = [];
  for (const side of [-1, 1]) {
    railSpots.push(spot(8.6, side * 6.6, Math.PI / 2 + side * 0.2), spot(12.2, side * 5.6, Math.PI / 2 + side * 0.2));
  }
  breakables.push(...props.row(() => makeBarrier({ style: 'rail', length: 3 }), railSpots).handles);

  // Warning stripes along both lips of the east mouth, where the plain breaks off.
  const paint = new GroundPaint(site);
  for (const sign of [-1, 1]) {
    const lips: number[] = [];
    const from = 18;
    const to = 66;
    for (let s = from; s <= to; s += 2) {
      const plain = site.floor(s, sign * 26);
      let lip = 26;
      for (let d = 4; d <= 26; d += 0.25) {
        if (site.floor(s, sign * d) >= plain - 0.3) {
          lip = d;
          break;
        }
      }
      lips.push(lip);
    }
    for (let i = 0; i + 1 < lips.length; i++) {
      // Smoothed over five stations, so the line does not follow every facet of the edge.
      const at = (k: number): number => {
        let sum = 0;
        let n = 0;
        for (let j = k - 2; j <= k + 2; j++) {
          if (j < 0 || j >= lips.length) continue;
          sum += lips[j];
          n++;
        }
        return sum / n + 1.1;
      };
      poseAt(from + i * 2, sign * at(i), pose);
      const ax = pose.x;
      const az = pose.z;
      poseAt(from + (i + 1) * 2, sign * at(i + 1), pose);
      paint.band(ax, az, pose.x, pose.z, 0.55, i % 2 === 0 ? TINT.lamp : TINT.trim);
    }
  }

  /* ------------------------------------------------------- canyon: rocks */

  /** A point of the course frame at `s0` (straight, not following the bend): `ds` on, `side` right. */
  const local = (s0: number, ds: number, side: number): [number, number] => {
    poseAt(s0, 0, pose);
    return [pose.x + pose.tx * ds - pose.tz * side, pose.z + pose.tz * ds + pose.tx * side];
  };

  /**
   * A rock fall off one wall (`sign`: -1 left, +1 right): a slumped slab of the wall with a
   * pile of boulders spilt from it, its innermost point at `edge` metres right of the line.
   */
  const fall = (s0: number, sign: number, edge: number, seed: number): void => {
    const foot = site.wall(s0, sign, 0.5);
    const floor = site.floor(s0);
    const back = foot + 3.2;
    const tip = 4.4;
    const outline: Outline = [
      local(s0, -7.5, sign * back),
      local(s0, -3.6, sign * (tip + 1.5)),
      local(s0, 0, sign * tip),
      local(s0, 3.6, sign * (tip + 1.5)),
      local(s0, 7.5, sign * back),
    ];
    site.hull(strata(site.paint(s0), outline, floor, 2.7, { seed, taper: 0.2, band: 0.7 }));
    poseAt(s0, 0, pose);
    const inX = pose.tz * sign;
    const inZ = -pose.tx * sign;
    const heading = headingOf(pose.tx, pose.tz);
    // The pile: its nearest rock stands exactly on `edge`.
    const pile = makeBoulders({ seed, size: 1.35, tones: MARS_TONES });
    const turn = seed * 1.7;
    rock(s0, pile, spot(s0, edge + sign * reachOf(pile, heading + turn, inX, inZ), turn));
    // Two more boulders up and down the course, each standing further back from the line.
    const up = makeRock({ seed: seed + 3, size: 1.3, tones: MARS_TONES_PALE });
    rock(s0, up, spot(s0 - 4.6, edge + sign * (2.4 + reachOf(up, heading + 0.6, inX, inZ)), 0.6));
    const down = makeRock({ seed: seed + 7, size: 1.2, tones: MARS_TONES });
    rock(s0, down, spot(s0 + 4.4, edge + sign * (1.7 + reachOf(down, heading + 2.1, inX, inZ)), 2.1));
    // The lane closes along a row of red studs running in from the wall.
    taper(site, s0 - 19, sign * (foot - 0.5), s0 - 5.5, edge - sign * 0.2, color);
  };
  fall(AT.fallA, -1, 1.0, 5);
  fall(AT.fallB, 1, -1.0, 8);

  // The natural arch: two buttresses standing out from the walls and a lintel of slabs across.
  {
    const s0 = AT.arch;
    const floor = site.floor(s0);
    for (const sign of [-1, 1]) {
      const back = site.wall(s0, sign, 0.5) + 3.2;
      const outline: Outline = [
        local(s0, -7.5, sign * back),
        local(s0, -2.2, sign * (ARCH_HALF + 0.2)),
        local(s0, -0.9, sign * ARCH_HALF),
        local(s0, 0.9, sign * ARCH_HALF),
        local(s0, 2.2, sign * (ARCH_HALF + 0.2)),
        local(s0, 7.5, sign * back),
      ];
      site.hull(strata(site.paint(s0), outline, floor, 6.5, { seed: 21 + sign, taper: 0.05, band: 0.95 }));
      taper(site, s0 - 13, sign * (back - 3.7), s0 - 3, sign * (ARCH_HALF - 0.35), color);
    }
    poseAt(s0, 0, pose);
    for (const box of lintel(site.paint(s0), pose, floor, { half: ARCH_HALF + 2.1, spring: 5.5, rise: 0.9, depth: 3.5, thick: 1.5, seed: 33 })) site.box(box);
    // Two lanterns hang under the span, well above the rover.
    const paintS = site.paint(s0);
    const glowS = site.glow(s0);
    const heading = headingOf(pose.tx, pose.tz);
    paintS.push({ p: [pose.x, floor, pose.z], r: [0, heading, 0] });
    glowS.push({ p: [pose.x, floor, pose.z], r: [0, heading, 0] });
    for (const side of [-2.1, 2.1]) {
      paintS.box(0.04, 1.5, 0.04, TINT.trim, { p: [side, 5.45, 0] });
      paintS.cyl(0.26, 0.26, 0.06, 6, TINT.trim, { p: [side, 4.72, 0] });
      paintS.cyl(0.15, 0.15, 0.05, 6, TINT.trim, { p: [side, 4.1, 0] });
      glowS.cyl(0.21, 0.16, 0.56, 6, TINT.lamp, { p: [side, 4.41, 0] });
    }
    paintS.pop();
    glowS.pop();
  }

  // The squeeze: a shoulder of rock off each wall, with the track through the gap between.
  {
    const s0 = AT.squeeze;
    const floor = site.floor(s0);
    for (const sign of [-1, 1]) {
      const back = site.wall(s0, sign, 0.5) + 3.4;
      const outline: Outline = [
        local(s0, -9, sign * back),
        local(s0, -3.2, sign * (SQUEEZE_HALF + 0.85)),
        local(s0, -1.2, sign * SQUEEZE_HALF),
        local(s0, 1.2, sign * SQUEEZE_HALF),
        local(s0, 3.2, sign * (SQUEEZE_HALF + 0.85)),
        local(s0, 9, sign * back),
      ];
      // Tapered away from the gap, so it only widens with height.
      site.hull(strata(site.paint(s0), outline, floor, 5.2, { seed: 41 + sign, taper: 0.07, band: 0.9, lean: [0, 0] }));
      taper(site, s0 - 12.5, sign * (back - 3.9), s0 - 3, sign * (SQUEEZE_HALF + 0.1), color);
    }
    // A lantern over each side of the gap, on an arm off the top of its shoulder.
    poseAt(s0, 0, pose);
    const paintS = site.paint(s0);
    const glowS = site.glow(s0);
    const heading = headingOf(pose.tx, pose.tz);
    paintS.push({ p: [pose.x, floor, pose.z], r: [0, heading, 0] });
    glowS.push({ p: [pose.x, floor, pose.z], r: [0, heading, 0] });
    for (const sign of [-1, 1]) {
      const x = sign * (SQUEEZE_HALF - 0.55);
      paintS.beam([sign * (SQUEEZE_HALF + 1.6), 5.05, 0], [x, 5.45, 0], 0.12, 0.12, TINT.trim);
      paintS.box(0.035, 0.6, 0.035, TINT.trim, { p: [x, 5.16, 0] });
      paintS.cyl(0.26, 0.26, 0.06, 6, TINT.trim, { p: [x, 4.86, 0] });
      paintS.cyl(0.15, 0.15, 0.05, 6, TINT.trim, { p: [x, 4.24, 0] });
      glowS.cyl(0.21, 0.16, 0.56, 6, TINT.lamp, { p: [x, 4.55, 0] });
    }
    paintS.pop();
    glowS.pop();
  }

  // The jump: a ledge of rock across the whole floor, a gentle rise and a short drop.
  {
    const s0 = AT.jump;
    poseAt(s0, 0, pose);
    const floor = site.floor(s0 + JUMP.length / 2);
    const heading = headingOf(pose.tx, pose.tz);
    const W = 11.5;
    const L = JUMP.length;
    const H = JUMP.height;
    const T = 0.25;
    const B = JUMP.back;
    const p = site.paint(s0);
    const l = site.glow(s0);
    p.push({ p: [pose.x, floor, pose.z], r: [0, heading, 0] });
    l.push({ p: [pose.x, floor, pose.z], r: [0, heading, 0] });
    const G = MARS_TONES_PALE;
    p.quad([-W, -0.02, 0.05], [W, -0.02, 0.05], [W, H, -L], [-W, H, -L], G.dust ?? G.base);
    p.quad([-W, H, -L], [W, H, -L], [W, H, -L - T], [-W, H, -L - T], G.base);
    p.quad([-W, H, -L - T], [W, H, -L - T], [W, -0.02, -L - T - B], [-W, -0.02, -L - T - B], G.dark);
    // Chevrons up the rise, and a line of light along the lip.
    for (const cx of [-4.4, 0, 4.4]) {
      for (let i = 0; i < 2; i++) {
        const f0 = 0.5 + i * 1.25;
        const at = (x: number, f: number): [number, number, number] => [cx + x, (H * f) / L + 0.03, -f];
        l.quad(at(-1.1, f0), at(0, f0 + 0.8), at(0, f0 + 1.25), at(-1.1, f0 + 0.45), TINT.lamp);
        l.quad(at(1.1, f0), at(1.1, f0 + 0.45), at(0, f0 + 1.25), at(0, f0 + 0.8), TINT.lamp);
      }
    }
    l.box(2 * W, 0.05, 0.1, TINT.lamp, { p: [0, H + 0.03, -L - 0.1] });
    p.pop();
    l.pop();
    const cos = Math.cos(heading);
    const sin = Math.sin(heading);
    const points: number[] = [];
    for (const x of [-W, W]) {
      for (const [y, z] of [[-0.5, 0.3], [0, 0], [H, -L], [H, -L - T], [0, -L - T - B], [-0.5, -L - T - B - 0.3]]) {
        points.push(x * cos + z * sin, y, -x * sin + z * cos);
      }
    }
    site.hull({ at: [pose.x, floor, pose.z], points: new Float32Array(points) }, 0.95);
  }

  // Boulders against the walls and on the plain: dressing that is the same at every quality
  // tier, because each one is solid.
  const dressing: readonly (readonly [s: number, side: number, size: number, seed: number, pile?: boolean])[] = [
    [70, 1, 1.5, 2],
    [108, -1, 1.3, 9],
    [160, 1, 1.4, 4],
    [166, -1, 1.1, 11],
    [190, 1, 1.6, 6],
    [197, -1, 1.2, 1],
    [212, 1, 1.2, 10],
  ];
  for (const [s, sign, size, seed] of dressing) {
    const foot = site.wall(s, sign, 0.5);
    const tones = seed % 2 === 0 ? MARS_TONES : MARS_TONES_PALE;
    rock(s, makeRock({ seed, size, tones }), spot(s, sign * (foot + 0.2), seed * 0.9));
  }
  const plainRocks: readonly (readonly [s: number, side: number, size: number, seed: number, pile: boolean])[] = [
    [272, -8.6, 1.0, 3, true],
    [286, 8.8, 1.3, 7, false],
    [318, 8.4, 0.9, 5, true],
    [334, -8.8, 1.4, 2, false],
    [366, 8.6, 1.1, 8, false],
    [378, -8.4, 0.85, 6, true],
  ];
  for (const [s, side, size, seed, pile] of plainRocks) {
    const tones = seed % 2 === 0 ? MARS_TONES : MARS_TONES_PALE;
    rock(s, pile ? makeBoulders({ seed, size, tones }) : makeRock({ seed, size, tones }), spot(s, side, seed * 1.1));
  }
  // Round the trailhead, clear of the lane and of the road in from the base.
  const trailRocks: readonly (readonly [dx: number, dz: number, size: number, seed: number, pile: boolean])[] = [
    [14.8, -9.6, 1.2, 4, true],
    [15.4, 6.2, 1.5, 9, false],
    [-11.5, 13.2, 1.0, 1, true],
    [-2.4, -16.4, 1.7, 6, false],
    [3.6, -17.2, 1.0, 3, false],
  ];
  for (const [dx, dz, size, seed, pile] of trailRocks) {
    const tones = seed % 2 === 0 ? MARS_TONES : MARS_TONES_PALE;
    rock(0, pile ? makeBoulders({ seed, size, tones }) : makeRock({ seed, size, tones }), { x: ZONE.center[0] + dx, z: ZONE.center[1] + dz, heading: seed * 0.7 });
  }

  /* ----------------------------------------------------- canyon: lights */

  // Studs along both edges of the track, from the mouth of the canyon to its far crest.
  studs(site, 10, AT.crest, rich ? 6 : 9, 3.45, TINT.lamp);
  // Lanterns on the walls wherever they stand tall enough, alternating sides.
  const pools = rich ? new Pools(site) : null;
  {
    let sign = 1;
    for (let s = 46; s <= 232; s += 15.5) {
      lantern(site, pools, s, sign, TINT.lamp);
      sign = -sign;
    }
  }
  pools?.build(group);

  const gates = new GateLights(site, group, still);
  const pads = new BoostPads(
    site,
    group,
    [
      { s: AT.refillA, side: 5.6 },
      { s: AT.refillB, side: 5.2 },
    ],
    still,
  );

  /* ------------------------------------------------- open ground, finish */

  // Marker posts either side of the track across the plain: lamps, each one breakable.
  const markerSpots: Placement[] = [spot(AT.crest + 5, -5.6), spot(AT.crest + 5, 5.6)];
  for (let s = 282, side = 1; s <= 386; s += 21, side = -side) markerSpots.push(spot(s, side * 5.4));
  breakables.push(...props.row(() => makeLampPost({ height: 3.2, color: TINT.lamp, halo: false, pool: false }), markerSpots).handles);

  const finishFrame = gantry(site, AT.finishGate, { chequer: true });
  const finishTitle = makeLabel('FINISH', { height: 0.8, weight: 700, color: TINT.hull, letterSpacing: 0.16, fontSize: 112, maxSize: 1024 });
  inFrame(finishFrame, 0, GANTRY.clearance + GANTRY.header / 2, 0.46, finishTitle.object.position);
  finishTitle.object.rotation.y = finishFrame.heading + Math.PI;
  props.add(finishTitle);
  const finishBack = new THREE.Mesh(finishTitle.object.geometry, finishTitle.material);
  inFrame(finishFrame, 0, GANTRY.clearance + GANTRY.header / 2, -0.46, finishBack.position);
  finishBack.rotation.y = finishFrame.heading;
  group.add(finishBack);

  // Cones draw the track in to the gate; rails stand outside its posts.
  const finishCones: Placement[] = [];
  const finishRails: Placement[] = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) finishCones.push(spot(AT.finish - 3 - i * 4.4, side * (4.5 + i * 0.3)));
    finishRails.push(spot(AT.finishGate - 0.4, side * 8.3, Math.PI / 2 - side * 0.5), spot(AT.finishGate - 2.4, side * 11, Math.PI / 2 - side * 0.5));
  }
  breakables.push(...props.row(() => makeCone({ color }), finishCones).handles);
  breakables.push(...props.row(() => makeBarrier({ style: 'rail', length: 3 }), finishRails).handles);

  paint.build(group, 'canyon-paint');
  site.build();

  /* ------------------------------------------------------------ the card */

  const card: CardData = {
    kicker: `${ZONE.name} · ${ZONE.subtitle}`,
    title: def.title,
    body: 'Down the east mouth, along the canyon floor and out over open ground to the gate at Touchdown Base. Pass the seven checkpoints in order. The rover is held on this mark and let go on green.',
    facts: [
      { label: 'Best run', value: '–' },
      { label: 'Last run', value: '–' },
      { label: 'Runs', value: '0' },
    ],
    tags: [`Gold ${formatResult(def, MEDALS[0])}`, `Silver ${formatResult(def, MEDALS[1])}`, `Bronze ${formatResult(def, MEDALS[2])}`],
    accent: color,
  };

  /** What is kept between visits: the ghost of the best run and the checkpoint times. */
  let memory: CanyonMemory = loadMemory(ctx.activities.record(ACTIVITY).best);
  /** The run just driven. The board shows it for `flash` seconds. */
  let result: RunResult | null = null;
  let flash = 0;

  /** Bring the start pad's card and the board up to date. */
  const refresh = (): void => {
    const record = ctx.activities.record(ACTIVITY);
    const best = record.best === null ? null : formatResult(def, record.best);
    const last = record.last === null ? null : formatResult(def, record.last);
    const facts = card.facts;
    if (facts) {
      facts[0].value = best ? (record.medal ? `${best} · ${record.medal}` : best) : '–';
      facts[1].value = last ?? '–';
      facts[2].value = String(record.plays);
    }
    const aim: Medal | null = record.medal ? NEXT_MEDAL[record.medal] : 'bronze';
    const target = aim ? { medal: aim, time: formatResult(def, MEDALS[aim === 'gold' ? 0 : aim === 'silver' ? 1 : 2]) } : null;
    board.show({
      best,
      last,
      runs: record.plays,
      medal: record.medal,
      target,
      bestSplits: memory.bestSplits,
      lastSplits: memory.lastSplits,
      result: flash > 0 ? result : null,
    });
  };
  refresh();

  /* ------------------------------------------------------------- the run */

  const play = (name: SfxName, opts?: { volume?: number; rate?: number }): void => {
    // The audio system is installed after the places, and may have failed to start.
    (ctx.audio as AudioSystem | undefined)?.play(name, opts);
  };
  const roverOf = (): RoverSystem | undefined => ctx.rover as RoverSystem | undefined;

  /** Height of the road at each sample of the line: the floor the rover is measured against. */
  const roadY = new Float32Array(SAMPLES);
  for (let i = 0; i < SAMPLES; i++) {
    samplePoint(i, pose);
    roadY[i] = ctx.terrain.heightAt(pose.x, pose.z);
  }

  let phase: 'free' | 'grid' | 'run' = 'free';
  let holding = false;
  let nextGate = 0;
  let missed = false;
  let idle = 0;
  /** Seconds off the course, and the whole seconds left that the status last showed. */
  let off = 0;
  let offShown = -1;
  /** Where the rover was when it was last seen to move, and the seconds since. */
  let prevX = NaN;
  let prevZ = NaN;
  let since = 0;
  const fix: Fix = { s: 0, side: 0, index: -1 };
  /** Clock at each checkpoint of the run in progress, then at the finish. */
  const splits: number[] = [];
  const recorder = new RunRecorder();
  let ghost: THREE.Object3D | null = null;
  /** Frames the ghost is still drawn, tiny, so that its shader is ready before it is needed. */
  let warming = 0;
  let runs = 0;

  const hold = (on: boolean): void => {
    if (holding === on) return;
    holding = on;
    roverOf()?.setHeld(on);
  };

  const status = (): void => {
    if (off > 0) ctx.activities.setStatus(OFF_STATUS[Math.max(0, Math.min(OFF_SECONDS, offShown))]);
    else if (missed) ctx.activities.setStatus(MISSED_STATUS[nextGate]);
    else if (nextGate >= gateCount) ctx.activities.setStatus('To the finish');
    else ctx.activities.setStatus(GATE_STATUS[nextGate]);
  };

  /** Stand every knocked-over cone, rail, post and sign of the course up again. */
  const restoreProps = (): void => {
    for (const handle of breakables) if (handle.broken) handle.restore();
  };

  // The offer to go again, where a run ended: a prompt without a pad, for a short while.
  const retry: Interactable = { id: 'canyon-retry', position: new THREE.Vector3(), radius: RETRY_REACH, prompt: 'Try again' };
  let retryFor = 0;
  let retryListed = false;
  /** Set when a run ends: the offer is placed on the next step, where the rover then is. */
  let retryPending: 'finish' | 'cancel' | null = null;
  const dropRetry = (): void => {
    retryFor = 0;
    retryPending = null;
    if (!retryListed) return;
    retryListed = false;
    ctx.interactions.remove(retry.id);
  };

  /** Back to free play: nothing held, every gate at rest, the lights idle, no ghost. */
  const settle = (): void => {
    phase = 'free';
    hold(false);
    missed = false;
    off = 0;
    offShown = -1;
    green = 0;
    gates.rest();
    if (ghost && warming === 0) ghost.visible = false;
  };

  /** The clock has started: the first gate is lit and the recorder runs. */
  const openRun = (): void => {
    nextGate = 0;
    missed = false;
    idle = 0;
    off = 0;
    offShown = -1;
    splits.length = 0;
    fix.index = -1;
    gates.show(0, false);
    status();
    const rover = roverOf();
    if (!rover) return;
    recorder.begin(rover.position, rover.quaternion);
    if (ghost && warming === 0) ghost.visible = memory.ghost !== null && poseGhost(memory.ghost, 0, ghost);
  };

  /** Put the rover on the mark, hold it there and count down. */
  const begin = (): void => {
    const rover = roverOf();
    if (!rover || ctx.worlds.current.id !== 'mars') return;
    const current = ctx.activities.current;
    // Pressed again while the lights are already counting: one start is enough.
    if (current && current.def.id === ACTIVITY && current.phase === 'countdown') return;
    dropRetry();
    restoreProps();
    rover.teleport(mark.x, mark.z, mark.heading);
    prevX = NaN;
    // Starting replaces a run in progress, and the cancel that goes with it settles the place:
    // the hold is set up after that.
    ctx.activities.start(ACTIVITY, { countdown: 3 });
    phase = 'grid';
    hold(true);
    ctx.activities.setStatus('Wait for green');
  };
  retry.onActivate = begin;

  const unsubscribe = [
    ctx.events.on('activity:start', ({ id }) => {
      if (id !== ACTIVITY) return;
      phase = 'run';
      hold(false);
      green = 1.6;
      restoreProps();
      openRun();
    }),
    ctx.events.on('activity:cancel', ({ id, reason, restart }) => {
      if (id !== ACTIVITY) return;
      settle();
      // Wherever the run fell apart, the next one is a key press away (unless the rover has left).
      if (!restart && reason !== 'Fast travel' && ctx.worlds.current.id === 'mars') retryPending = 'cancel';
    }),
    ctx.events.on('activity:finish', (outcome) => {
      if (outcome.id !== ACTIVITY) return;
      runs++;
      memory.lastSplits = [...splits];
      if (outcome.improved) {
        // The ghost is always the record run; a record too long to record leaves none.
        memory.ghost = recorder.toRun(outcome.value);
        memory.bestSplits = [...splits];
      }
      saveMemory(memory);
      result = {
        time: formatResult(def, outcome.value),
        medal: outcome.medal,
        delta: outcome.previous === null ? null : outcome.value - outcome.previous,
        // As on the HUD: a first run is only a record worth announcing if it earned a medal.
        record: outcome.improved && (outcome.previous !== null || outcome.medal !== null),
      };
      flash = RESULT_SECONDS;
      settle();
      refresh();
      retryPending = 'finish';
    }),
    ctx.events.on('activity:records', () => {
      if (ctx.activities.record(ACTIVITY).best === null) {
        memory = { ghost: null, bestSplits: [], lastSplits: [] };
        clearMemory();
        if (ghost && warming === 0) ghost.visible = false;
        result = null;
        flash = 0;
      }
      refresh();
    }),
    ctx.events.on('rover:respawn', () => {
      if (ctx.activities.current?.def.id === ACTIVITY) ctx.activities.cancel('Rover reset');
    }),
    ctx.events.on('rover:travel', dropRetry),
    ctx.events.on('world:change', dropRetry),
  ];

  props.beacon(
    {
      id: 'canyon-start',
      position: new THREE.Vector3(mark.x, 0, mark.z),
      radius: 3.4,
      prompt: 'Start the run',
      card,
      onFocus: refresh,
      onActivate: begin,
    },
    { color, radius: 1.9 },
  );

  // At the finish, beside the gate: the way back to the start mark for another run.
  poseAt(AT.finishGate + 1.4, 8.4, pose);
  const againPad = makeBeaconPad({ color, radius: 1.7 });
  props.place(againPad, { x: pose.x, z: pose.z }, { collide: false });
  const again: Interactable = {
    id: 'canyon-restart',
    position: new THREE.Vector3(pose.x, 0, pose.z),
    radius: 4.2,
    prompt: 'Run again',
    onFocus: () => againPad.setActive(true),
    onBlur: () => againPad.setActive(false),
    onActivate: begin,
  };
  ctx.interactions.add(again);

  /** Did the move from the previous position to (x, z) cross `line` forwards, within `reach` of its middle? */
  const crossed = (line: Line, x: number, z: number, reach: number): number => {
    const before = along(line, prevX, prevZ);
    const now = along(line, x, z);
    if (before >= 0 || now < 0 || Math.abs(across(line, x, z)) > reach) return -1;
    // The share of the move that came after the line.
    return now / (now - before);
  };

  const debug = {
    at: AT,
    gates: GATES,
    medals: MEDALS,
    mark,
    lookout: deck,
    /** World pose of the line `s` metres along it, `side` metres to the right. */
    poseAt: (s: number, side = 0): Pose & { heading: number } => {
      const out = poseAt(s, side, { x: 0, z: 0, tx: 0, tz: 1 });
      return { ...out, heading: headingOf(out.tx, out.tz) };
    },
    locate: (x: number, z: number): Fix => locate(x, z, -1, { s: 0, side: 0, index: -1 }),
    start: begin,
    get phase(): string {
      return phase;
    },
    get nextGate(): number {
      return nextGate;
    },
    get missed(): boolean {
      return missed;
    },
    get off(): number {
      return off;
    },
    get runs(): number {
      return runs;
    },
    get retry(): { listed: boolean; seconds: number; radius: number } {
      return { listed: retryListed, seconds: retryFor, radius: retry.radius };
    },
    get ghost(): { time: number; samples: number; visible: boolean } | null {
      return memory.ghost ? { time: memory.ghost.time, samples: memory.ghost.count, visible: Boolean(ghost?.visible) } : null;
    },
    get splits(): { best: readonly number[]; last: readonly number[] } {
      return { best: memory.bestSplits, last: memory.lastSplits };
    },
    get breakables(): { count: number; broken: number } {
      return { count: breakables.length, broken: breakables.filter((handle) => handle.broken).length };
    },
    handles: breakables,
  };
  group.userData.debug = debug;

  return {
    fixedUpdate(dt) {
      const rover = roverOf();
      if (!rover || rover.stowed) return;
      const { x, y, z } = rover.position;

      if (retryPending) {
        const where = rover.body.translation();
        if (retryPending === 'finish') {
          retry.position.copy(again.position);
          retry.radius = RETRY_REACH_FINISH;
          retry.prompt = 'Run again';
        } else {
          retry.position.set(where.x, 0, where.z);
          retry.radius = RETRY_REACH;
          retry.prompt = 'Try again';
        }
        retryPending = null;
        retryFor = RETRY_SECONDS;
        if (!retryListed) {
          retryListed = true;
          ctx.interactions.add(retry);
        }
      } else if (retryFor > 0) {
        retryFor -= dt;
        if (retryFor <= 0) dropRetry();
      }

      if (pads.step(dt, x, y, z)) {
        rover.refillBoost();
        play('collect');
      }

      since += dt;
      const first = Number.isNaN(prevX);
      const moved = first || x !== prevX || z !== prevZ;
      if (!moved) {
        if (phase === 'run') {
          idle += dt;
          if (idle > IDLE_SECONDS) ctx.activities.cancel('Run abandoned');
        }
        return;
      }
      const jumped = first || Math.hypot(x - prevX, z - prevZ) > TELEPORT;
      const span = since;
      since = 0;

      const run = ctx.activities.current;
      if (phase === 'run' && (!run || run.def.id !== ACTIVITY)) settle();
      if (phase === 'run' && run && run.phase === 'running') {
        if (jumped && !first) {
          ctx.activities.cancel('Rover moved off the course');
        } else if (!jumped) {
          // The next gate, then any later one crossed out of turn.
          if (nextGate < gateCount && crossed(GATE_LINES[nextGate], x, z, GATES[nextGate].reach) >= 0) {
            splits[nextGate] = run.time;
            const best = memory.bestSplits[nextGate];
            ctx.activities.split(`Checkpoint ${nextGate + 1}`, best !== undefined ? run.time - best : undefined);
            nextGate++;
            missed = false;
            gates.show(nextGate, false);
            status();
          } else if (!missed) {
            for (let i = nextGate + 1; i < gateCount; i++) {
              if (crossed(GATE_LINES[i], x, z, GATES[i].reach) < 0) continue;
              missed = true;
              gates.show(nextGate, true);
              status();
              ctx.events.emit('ui:notice', { text: 'Missed a checkpoint. Go back to the bright gate.' });
              break;
            }
          }

          const f = crossed(finishLine, x, z, FINISH_REACH);
          if (f >= 0) {
            if (nextGate >= gateCount) {
              const value = run.time - Math.min(run.time, f * span);
              splits[gateCount] = value;
              ctx.activities.finish(value);
            } else {
              ctx.activities.cancel('Missed a checkpoint');
            }
          }
        }
      }
      prevX = x;
      prevZ = z;

      if (phase !== 'run') return;
      const live = ctx.activities.current;
      if (!live || live.def.id !== ACTIVITY || live.phase !== 'running') return;

      // Backwards past the last checkpoint passed, or behind the start mark.
      const behind = nextGate > 0 ? GATE_LINES[nextGate - 1] : markLine;
      if (along(behind, x, z) < -BACK && Math.abs(across(behind, x, z)) < 16) {
        ctx.activities.cancel(nextGate > 0 ? `Went back past checkpoint ${nextGate}` : 'Went back behind the start');
        return;
      }

      // Off the course: far from the line, or up out of the canyon on to the plain.
      locate(x, z, fix.index, fix);
      const road = roadY[fix.index];
      const depth = -road;
      const out = Math.abs(fix.side) > OFF_SIDE || (depth > CANYON_DEPTH && ctx.terrain.heightAt(x, z) - road > OFF_CLIMB * depth + 0.6);
      if (out) {
        off += span;
        if (off > OFF_SECONDS) {
          ctx.activities.cancel('Left the course');
          return;
        }
        const left = Math.ceil(OFF_SECONDS - off);
        if (left !== offShown) {
          if (offShown < 0) ctx.events.emit('ui:notice', { text: 'Off the course. Get back to the track.' });
          offShown = left;
          status();
        }
      } else if (off > 0) {
        off = 0;
        offShown = -1;
        status();
      }

      idle = Math.abs(rover.speed) < 1.5 ? idle + span : 0;
      if (idle > IDLE_SECONDS) ctx.activities.cancel('Run abandoned');
      else if (live.time > RUN_LIMIT) ctx.activities.cancel('Out of time');
      else recorder.step(span, rover.position, rover.quaternion);
    },

    update(dt, elapsed) {
      props.update(dt, elapsed);
      againPad.update(dt, elapsed);
      gates.update(elapsed);
      pads.update(elapsed);

      const run = ctx.activities.current;
      const mine = run && run.def.id === ACTIVITY ? run : null;

      // Start lights: they fill up red through the countdown and turn green at the start.
      if (green > 0) green -= dt;
      if (mine && mine.phase === 'countdown') setLamps(Math.min(GANTRY.lights, 1 + Math.floor((1 - mine.countdown / 3) * GANTRY.lights)), color, 2.2);
      else if (green > 0) setLamps(GANTRY.lights, TINT.boost, 2);
      else setLamps(GANTRY.lights, color, mine ? 1.1 : 0.6);

      // The ghost is made on the first frame the rover exists and drawn, tiny, for a few frames.
      if (!ghost) {
        const rover = roverOf();
        if (rover) {
          ghost = rover.makeGhost(color);
          ghost.scale.setScalar(0.001);
          ghost.position.copy(rover.position);
          group.add(ghost);
          warming = 8;
        }
      } else if (warming > 0) {
        if (--warming === 0) {
          ghost.visible = false;
          ghost.scale.setScalar(1);
        }
      } else if (ghost.visible && memory.ghost) {
        ghost.visible = mine !== null && mine.phase === 'running' && poseGhost(memory.ghost, mine.time, ghost);
      }

      if (flash > 0) {
        flash -= dt;
        if (flash <= 0) refresh();
      }
    },

    dispose() {
      for (const stop of unsubscribe) stop();
      if (ctx.activities.current?.def.id === ACTIVITY) ctx.activities.cancel('Closed');
      hold(false);
      dropRetry();
      ctx.interactions.remove(again.id);
      if (ghost) (ghost.userData.dispose as (() => void) | undefined)?.();
      ghost = null;
      gates.dispose();
      pads.dispose();
      pools?.dispose();
      paint.dispose();
      lamps.removeFromParent();
      lamps.dispose();
      lampGeometry.dispose();
      lampMaterial.dispose();
      titleBack.removeFromParent();
      finishBack.removeFromParent();
      screen.removeFromParent();
      screenGeometry.dispose();
      screenMaterial.dispose();
      board.dispose();
      delete group.userData.debug;
      // Breakables first (the set does that), then the colliders they stood on.
      props.dispose();
      site.dispose();
    },
  };
}
