/**
 * DUST CIRCUIT: the race track. A closed lap of about 380 m round the biggest disc on the map,
 * with a pit lane the visitor drives straight into, a start gantry with lights, a timing tower
 * (the landmark) inside the last corner, a jump on the back straight and two boost pads.
 *
 * The activity is "Hot lap" (`circuit.lap`). Driving under the gantry starts a flying lap; the
 * nine gates must be passed in order; crossing the line again ends the lap and starts the next.
 * The beacon at the mouth of the pit lane lines the rover up on the grid for a standing start:
 * it is let go on green and its clock starts at the line, like any other lap.
 * The best lap is replayed as a ghost.
 * A painted bay in front of the pit hangar opens the rover garage without starting a lap.
 *
 * The jump stands at the head of the back straight. Flight lengths and lap times are with JUMP
 * (circuit/track.ts) and MEDALS below.
 *
 * The shape of the lap is in circuit/layout.ts; this file stands things on it and runs the laps.
 */
import * as THREE from 'three';
import { PALETTE } from '../../config';
import { formatResult } from '../../core/activities';
import { ghostsShown } from '../../core/ghosts/store';
import { carveBreakable } from '../breakage';
import { glow } from '../materials';
import {
  Sculpt,
  breakHandle,
  createPropSet,
  headingTo,
  makeCrate,
  makeGateway,
  makeHangar,
  makePylon,
  makeRamp,
  makeSignpost,
} from '../props';
import { makeLabel } from '../text';
import type { ActivityDef, AudioSystem, BreakableHandle, CardData, GameContext, Medal, RoverSystem, SfxName, System } from '../../types';
import { ARRIVALS, WALL, WALL_SIDE } from './circuit/arrivals';
import { makeLapBoard, makeLapReadout, type LapResult } from './circuit/board';
import { CHEVRONS, Furniture, GANTRY, TOWER } from './circuit/furniture';
import { GATE_LINES, GATE_REACH, GATE_S, GateLights, SECTORS, START_LINE, across, along, type Line } from './circuit/gates';
import { LapRecorder, clearGhost, loadGhost, poseGhost, saveGhost, type GhostLap } from './circuit/ghost';
import { AT, LAP_LENGTH, LINE_S, SPOT, SWEEPER_RADIUS, TRACK_HALF, ZONE, headingOf, poseAt, worldX, worldZ, type TrackPose } from './circuit/layout';
import { GroundPaint, MARK_Y } from './circuit/paint';
import { BOOST_PAD, BOOST_PADS, GRID_S, JUMP, paintTrack } from './circuit/track';

const ACTIVITY = 'circuit.lap';
/**
 * Gold, silver, bronze in seconds, set from scripted flying laps (a pursuit driver on the
 * centre-line, rover as tuned: 14 m/s, 22 boosted):
 *   clean, no boost, smooth or on/off steering          30.9 to 31.4 s
 *   some boost: only where 14 m of straight lie ahead   29.9 to 30.0 s
 *   boost on every straight, late braking               29.0 to 29.2 s
 *   no boost, every bend at the limit of grip           29.3 s
 *   cautious: 12 m/s at most, early on the brakes, off line   39.7 s
 *   standing start, boosted                             29.5 s (0.4 s behind the same lap flying)
 * A person is a second or two slower than the script at each of these. Gold is out of reach of
 * a clean lap without boost and needs a committed one with it (or a flawless one without);
 * silver is a clean lap without boost; bronze a careful first lap without a disaster.
 */
const MEDALS: readonly [number, number, number] = [30.5, 34, 45];

/** The run is abandoned after this long at a standstill, or this long on one lap. */
const IDLE_SECONDS = 25;
const LAP_LIMIT = 300;
/** After green the rover has this long to cross the line 2.6 m ahead of it. */
const GRID_LIMIT = 20;
/** Seconds the tower screens show the lap just driven before they go back to the record. */
const RESULT_SECONDS = 12;
/** Seconds a boost pad rests after it was used. */
const PAD_REST = 3;
/** A move of more than this between two looks at the rover is a teleport, not driving. */
const TELEPORT = 6;

const NEXT_MEDAL: Record<Medal, Medal | null> = { bronze: 'silver', silver: 'gold', gold: null };

interface Pad {
  line: Line;
  rest: number;
  material: THREE.MeshBasicMaterial;
}

export function createCircuitZone(ctx: GameContext): System {
  const detail = ctx.quality.settings.detail;
  const rich = detail >= 0.6;
  const still = ctx.reducedMotion;
  const color = ZONE.color;
  const gateCount = GATE_S.length;

  const props = createPropSet(ctx, 'circuit');
  const group = props.group;
  const pose: TrackPose = { x: 0, z: 0, tx: 0, tz: 1, k: 0 };

  const def: ActivityDef = { id: ACTIVITY, zone: 'circuit', title: 'Hot lap', kind: 'time', medals: MEDALS, runNoun: 'lap' };
  ctx.activities.register(def);

  /* ------------------------------------------------------------ the ground */

  const paint = new GroundPaint();
  paintTrack(paint);
  // Door at v = -8.75 m. The two rails and the chevron share the track's single mesh.
  const bay = { x: worldX(22), z: worldZ(-11.2), tx: 0, tz: 1, k: 0 };
  for (const side of [-1.55, 1.55]) paint.rect(bay, side, 0.16, 3.9, MARK_Y, PALETTE.hull);
  paint.chevron(bay, 0, 1.05, MARK_Y, color);
  paint.build(group);

  /* ---------------------------------------------------------- structures */

  const furniture = new Furniture();
  // The wall round the outside of the lap, open between two posts where each ring road arrives.
  const sweep = (Math.PI * SWEEPER_RADIUS) / 2;
  const arrows = (s: number): boolean => (s > AT.eastSweeper + 4 && s < AT.eastSweeper + sweep - 3) || (s > AT.westSweeper + 4 && s < AT.westSweeper + sweep - 3);
  let wallFrom: number = WALL.from;
  for (const arrival of ARRIVALS) {
    furniture.wall(wallFrom, arrival.from, arrows);
    furniture.wallPost(arrival.from);
    furniture.wallPost(arrival.to);
    wallFrom = arrival.to;
  }
  furniture.wall(wallFrom, WALL.to, arrows);
  furniture.gantry(poseAt(LINE_S, 0, pose));
  // The tower stands inside the last corner: beside the arch as seen from the spawn point, not behind it.
  const towerX = worldX(SPOT.westLoop.u);
  const towerZ = worldZ(SPOT.westLoop.v);
  furniture.tower(towerX, towerZ);
  furniture.grandstand(worldX(-22), worldZ(-2.5), -Math.PI / 2, rich ? 26 : 10);
  furniture.bollard(worldX(SPOT.eastLoop.u), worldZ(SPOT.eastLoop.v));
  furniture.bollard(worldX(SPOT.pitEnd.u), worldZ(SPOT.pitEnd.v));
  // Chevron boards straight ahead of the approach to each tight loop.
  furniture.chevronRow(worldX(-6.5), worldZ(SPOT.pitEnd.v + 19.4), 0, 4, false);
  furniture.chevronRow(worldX(17.5), worldZ(SPOT.eastLoop.v - 18.9), Math.PI, 4, true);
  furniture.chevronRow(worldX(-28.5), worldZ(SPOT.westLoop.v - 18.9), Math.PI, 4, true);
  furniture.build(ctx, group);

  // The chevron boards are street furniture: rammed at speed, a whole row is knocked flat as one
  // panel and its feet stay standing. A row is part of the merged mesh, so it is cut out of
  // that when it goes. (The wall round the lap and its posts, the gantry, the tower and the
  // markers inside the loops define the track: they stay solid.)
  const furnitureBreaks: BreakableHandle[] = [];
  const structures = furniture.structures;
  for (const row of furniture.chevrons) {
    if (!structures || !row.collider) continue;
    // What falls is everything above the feet; its shapes are measured from its middle.
    const cut = CHEVRONS.foot + 0.005;
    const top = CHEVRONS.height + 0.1;
    const middle = (cut + top) / 2;
    const span = row.halfWidth - 0.17;
    furnitureBreaks.push(
      carveBreakable(ctx, {
        kind: 'panel',
        meshes: [structures],
        // Every row faces north or south, so it lies along X: the box needs no turn of its own.
        region: { x: row.x, z: row.z, halfX: row.halfWidth + 0.1, halfZ: 0.32, y0: -0.02, y1: top },
        stumpTop: cut,
        colliders: [row.collider],
        radius: row.halfWidth,
        height: CHEVRONS.height,
        mass: 40,
        // A row is wider than the rover can be thrown clear of, so the rover drives through it:
        // at speed it is on top of the row while that is still coming down. Its hull does not
        // touch the row for the first second, and the boards have no shape of their own for its
        // wheels (rays) to take for a ramp. With either, a boosted rover was tipped nose up and
        // went over the wall beyond.
        hullFree: 1,
        // A rail along the middle of the boards, then, and a shoe on every post. The weight is
        // shared out evenly between the shapes, so the shoes put most of it at the foot: struck
        // at bumper height the row goes over backwards about its feet, instead of sailing off
        // down the track. The shoes are thin: a row struck end on cannot stay standing on them,
        // and lies on them and the rail.
        shapes: () => [
          ctx.rapier.ColliderDesc.cuboid(span, 0.04, 0.08).setTranslation(0, (cut + top - 0.1) / 2 - middle, 0),
          ...row.posts.map((px) => ctx.rapier.ColliderDesc.cuboid(0.1, 0.08, 0.03).setTranslation(px, cut + 0.1 - middle, 0)),
        ],
      }),
    );
  }
  const chevronCount = furnitureBreaks.length;

  // Entrance: the gateway between the spawn point and the pit lane.
  const archX = worldX(SPOT.arch.u);
  const archZ = worldZ(SPOT.arch.v);
  props.place(makeGateway({ label: ZONE.name, sublabel: ZONE.subtitle, color, span: 15, height: 6.2 }), {
    x: archX,
    z: archZ,
    heading: headingTo(archX, archZ, ZONE.spawn.x, ZONE.spawn.z),
  });

  // The jump: the whole width of the back straight, so nobody clips the side of it. A shorter
  // ramp stands back to back with it, so the far side is a slope and not a wall.
  poseAt(JUMP.s + JUMP.length / 2, 0, pose);
  const jumpHeading = headingOf(pose.tx, pose.tz);
  props.place(makeRamp({ width: 2 * TRACK_HALF, length: JUMP.length, height: JUMP.height, color }), { x: pose.x, z: pose.z, heading: jumpHeading });
  poseAt(JUMP.s + JUMP.length + JUMP.back / 2, 0, pose);
  props.place(makeRamp({ width: 2 * TRACK_HALF, length: JUMP.back, height: JUMP.height, color }), { x: pose.x, z: pose.z, heading: jumpHeading + Math.PI });

  // The pit garage, between the return leg and the east side of the lap, open to the paddock.
  props.place(makeHangar({ width: 7, depth: 6.5, height: 4.8, label: 'Pit', color }), { x: worldX(22), z: worldZ(-5.5), heading: 0 });
  ctx.interactions.add({
    id: 'circuit-garage',
    position: new THREE.Vector3(bay.x, 0, bay.z),
    radius: 3,
    prompt: 'Open garage',
    card: {
      kicker: 'Pit lane',
      title: 'Rover garage',
      body: 'Change the wheels, tune the suspension and set the colours of the cabin, headlights and boost trail.',
      accent: color,
    },
    onActivate() { ctx.events.emit('ui:tool', { id: 'garage' }); },
  });
  for (let i = 0; i < 3; i++) props.spawn(makeCrate({ tone: i === 1 ? 'dark' : 'hull', size: i === 2 ? 'small' : 'medium' }), { x: worldX(20.4 + i * 1.3), z: worldZ(-3.6), heading: i * 0.4 });

  // Fingerposts where the ring roads come in: the track is through the opening, the paddock round
  // to the north. They stand hard against the wall beside the opening, on its north side, so
  // there is no gap behind them to squeeze into. White boards: they are read against the light.
  for (const arrival of ARRIVALS) {
    const fromZ = poseAt(arrival.from, WALL_SIDE, pose).z;
    const toZ = poseAt(arrival.to, WALL_SIDE, pose).z;
    poseAt(fromZ < toZ ? arrival.from - 1.3 : arrival.to + 1.3, WALL_SIDE - 0.8, pose);
    const x = pose.x;
    const z = pose.z;
    const side = Math.sign(x - worldX(0));
    poseAt(arrival.s, 0, pose);
    const post = props.place(
      makeSignpost({
        boards: [
          { text: 'Track', direction: headingTo(x, z, pose.x, pose.z) },
          { text: 'Paddock', direction: headingTo(x, z, worldX(side * 30), worldZ(-49)) },
        ],
      }),
      { x, z },
    );
    // A kit fingerpost: the prop set has made it breakable. Kept with the rest of what breaks here.
    const handle = breakHandle(post);
    if (handle) furnitureBreaks.push(handle);
  }
  /**
   * Put back whatever of the circuit's furniture lies broken. The service does this at the
   * start of every lap (a flying lap is an 'activity:start'); a standing start asks for it
   * before the rover is put on the grid, so nothing lies on the track through the count.
   */
  const standFurniture = (): void => {
    for (const handle of furnitureBreaks) handle.restore();
  };

  // A line of cones down the pit lane, to weave through or scatter.
  for (let i = 0; i < 5; i++) {
    props.spawn(makePylon({ color: i % 2 === 0 ? color : PALETTE.accent3 }), { x: worldX(SPOT.beacon.u + (i % 2 === 0 ? -0.9 : 0.9)), z: worldZ(-23 + i * 6.5), scale: 1.3 });
  }

  /* ------------------------------------------------------- gantry lights */

  const gantryHeading = Math.atan2(START_LINE.tx, START_LINE.tz);
  /** A point given in the gantry's own frame (x across, z towards the back), in world space. */
  const onGantry = (x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 =>
    out.set(START_LINE.x + x * Math.cos(gantryHeading) + z * Math.sin(gantryHeading), y, START_LINE.z - x * Math.sin(gantryHeading) + z * Math.cos(gantryHeading));

  const title = makeLabel('START  ·  FINISH', { height: 0.66, weight: 700, color: PALETTE.hull, letterSpacing: 0.12, fontSize: 96 });
  onGantry(0, GANTRY.clearance + 0.75, -0.46, title.object.position);
  title.object.rotation.y = gantryHeading;
  props.add(title);
  const titleBack = new THREE.Mesh(title.object.geometry, title.material);
  onGantry(0, GANTRY.clearance + 0.75, 0.46, titleBack.position);
  titleBack.rotation.y = gantryHeading + Math.PI;
  group.add(titleBack);

  // The same face shows the lap just driven: it is what a visitor sees who pulls up past the line.
  const readout = makeLapReadout(color);
  const readoutGeometry = new THREE.PlaneGeometry(1.02 * readout.aspect, 1.02);
  const readoutMaterial = new THREE.MeshBasicMaterial({ map: readout.texture, toneMapped: false });
  const readoutMesh = new THREE.Mesh(readoutGeometry, readoutMaterial);
  readoutMesh.name = 'circuit-lap-readout';
  onGantry(0, GANTRY.clearance + 0.75, 0.47, readoutMesh.position);
  readoutMesh.rotation.y = gantryHeading;
  readoutMesh.visible = false;
  group.add(readoutMesh);

  const lampGeometry = new THREE.CylinderGeometry(0.3, 0.3, 0.1, rich ? 14 : 8);
  lampGeometry.rotateX(Math.PI / 2);
  const lampMaterial = new THREE.MeshBasicMaterial({ toneMapped: false });
  const lamps = new THREE.InstancedMesh(lampGeometry, lampMaterial, GANTRY.lights);
  lamps.name = 'circuit-start-lights';
  {
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), gantryHeading);
    const one = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < GANTRY.lights; i++) {
      // Seen from the grid the lights fill from left to right.
      onGantry((i - (GANTRY.lights - 1) / 2) * -GANTRY.lightSpacing, GANTRY.lightY, -0.2, p);
      lamps.setMatrixAt(i, m.compose(p, q, one));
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
      else lampColor.set(PALETTE.trimLight).multiplyScalar(0.55);
      lamps.setColorAt(i, lampColor);
    }
    if (lamps.instanceColor) lamps.instanceColor.needsUpdate = true;
  };
  setLamps(GANTRY.lights, color, 0.6);
  /** Seconds the lights still show green after a start. */
  let green = 0;

  /* -------------------------------------------------------- tower screens */

  const board = makeLapBoard(color);
  const screenGeometry = new THREE.PlaneGeometry(TOWER.boardWidth, TOWER.boardHeight);
  const screenMaterial = new THREE.MeshBasicMaterial({ map: board.texture, toneMapped: false });
  for (const face of [-1, 1]) {
    const screen = new THREE.Mesh(screenGeometry, screenMaterial);
    screen.name = 'circuit-lap-board';
    screen.position.set(towerX, TOWER.boardY, towerZ + face * (TOWER.boardZ + 0.03));
    if (face === -1) screen.rotation.y = Math.PI;
    group.add(screen);
  }

  /* ------------------------------------------------------ gates and pads */

  const gates = new GateLights(group, still);

  const padGeometry = (() => {
    const s = new Sculpt();
    const half = BOOST_PAD.across / 2 - 0.5;
    const thick = 0.5;
    for (let i = 0; i < 3; i++) {
      // Chevrons pointing along -Z, the direction of travel once the pad is turned to its heading.
      const z0 = 1.2 - i * 0.95;
      s.quad([-half, 0, z0], [0, 0, z0 - 0.9], [0, 0, z0 - 0.9 - thick], [-half, 0, z0 - thick], '#ffffff');
      s.quad([half, 0, z0], [half, 0, z0 - thick], [0, 0, z0 - 0.9 - thick], [0, 0, z0 - 0.9], '#ffffff');
    }
    return s.build();
  })();
  const padTint = new THREE.Color(PALETTE.accent2);
  const pads: Pad[] = BOOST_PADS.map((s) => {
    poseAt(s, 0, pose);
    const material = glow(PALETTE.accent2, 1.5).clone();
    // The pad lies on the painted track, which is itself pulled towards the camera: more of the same here.
    material.polygonOffset = true;
    material.polygonOffsetFactor = -4;
    material.polygonOffsetUnits = -4;
    const mesh = new THREE.Mesh(padGeometry, material);
    mesh.name = 'circuit-boost-pad';
    mesh.position.set(pose.x, MARK_Y + 0.02, pose.z);
    mesh.rotation.y = headingOf(pose.tx, pose.tz);
    group.add(mesh);
    return { line: { x: pose.x, z: pose.z, tx: pose.tx, tz: pose.tz }, rest: 0, material };
  });

  /* ------------------------------------------------------------ the card */

  const card: CardData = {
    kicker: `${ZONE.name} · ${ZONE.subtitle}`,
    title: def.title,
    body: 'Drive under the gantry to start a flying lap, and pass every gate in order. Or start from here: the rover is lined up on the grid and let go on green, and the clock starts as it crosses the line.',
    facts: [
      { label: 'Best lap', value: '–' },
      { label: 'Last lap', value: '–' },
      { label: 'Laps', value: '0' },
    ],
    tags: [`Gold ${formatResult(def, MEDALS[0])}`, `Silver ${formatResult(def, MEDALS[1])}`, `Bronze ${formatResult(def, MEDALS[2])}`],
    accent: color,
  };

  /** The lap just driven. The gantry shows it until the next one; the tower for `flash` seconds. */
  let result: LapResult | null = null;
  let flash = 0;

  /** Bring the beacon's card, the tower screens and the gantry up to date. */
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
    board.show({ best, last, laps: record.plays, medal: record.medal, target, result: flash > 0 ? result : null });
    if (result) readout.show(result);
    readoutMesh.visible = result !== null;
    titleBack.visible = result === null;
  };
  refresh();

  /* ------------------------------------------------------------- the lap */

  const play = (name: SfxName, opts?: { volume?: number; rate?: number }): void => {
    // The audio system is installed after the zones, and may have failed to start.
    (ctx.audio as AudioSystem | undefined)?.play(name, opts);
  };
  const roverOf = (): RoverSystem | undefined => ctx.rover as RoverSystem | undefined;

  let phase: 'free' | 'grid' | 'lap' = 'free';
  let holding = false;
  let nextGate = 0;
  let missed = false;
  let idle = 0;
  /** Gates crossed backwards in a row: at two the visitor is told which way the lap runs. */
  let wrongWay = 0;
  /** A standing start begins short of the line: the clock is held until the rover crosses it. */
  let standing = false;
  let shortOfLine = false;
  /** Seconds since green with the line still ahead. */
  let offLine = 0;
  /** Where the rover was when it was last seen to move, and the seconds since. */
  let prevX = NaN;
  let prevZ = NaN;
  let since = 0;
  const splits: number[] = [];
  const recorder = new LapRecorder();
  const stored = ctx.activities.record(ACTIVITY).best;
  let best: GhostLap | null = stored === null ? null : loadGhost(stored);
  let ghost: THREE.Object3D | null = null;
  let laps = 0;

  const hold = (on: boolean): void => {
    if (holding === on) return;
    holding = on;
    roverOf()?.setHeld(on);
  };

  const status = (): void => {
    if (shortOfLine) ctx.activities.setStatus('The clock starts at the line');
    else if (missed) ctx.activities.setStatus(`Missed checkpoint ${nextGate + 1}`);
    else if (nextGate >= gateCount) ctx.activities.setStatus('Back to the line');
    else ctx.activities.setStatus(`Checkpoint ${nextGate + 1} / ${gateCount}`);
  };

  /** Back to free play: nothing held, every gate at rest, the lights idle, no ghost. */
  const settle = (): void => {
    phase = 'free';
    hold(false);
    missed = false;
    standing = false;
    shortOfLine = false;
    green = 0;
    gates.rest();
    if (ghost) ghost.visible = false;
  };

  /** A lap begins here and now: at the start for a flying lap, at the line after a standing start. */
  const openLap = (): void => {
    nextGate = 0;
    missed = false;
    idle = 0;
    splits.length = 0;
    gates.show(0, false);
    status();
    const rover = roverOf();
    if (!rover) return;
    recorder.begin(rover.position.x, rover.position.y, rover.position.z, rover.heading);
    if (!best) return;
    if (!ghost) {
      ghost = rover.makeGhost(color);
      group.add(ghost);
    }
    // The ghost's lap began at the line: after a standing start it waits there for the rover.
    ghost.visible = !shortOfLine && poseGhost(best, 0, ghost);
  };

  const startFlying = (overshoot: number): void => {
    ctx.activities.start(ACTIVITY, { countdown: 0 });
    // The line was crossed part of the way through the step: the clock starts from there.
    ctx.activities.addTime(overshoot);
  };

  const standingStart = (): void => {
    const rover = roverOf();
    if (!rover) return;
    const current = ctx.activities.current;
    // Pressed again while the lights are already counting: one start is enough.
    if (current && current.def.id === ACTIVITY && current.phase === 'countdown') return;
    props.reset();
    standFurniture();
    poseAt(GRID_S, 0, pose);
    rover.teleport(pose.x, pose.z, headingOf(pose.tx, pose.tz));
    prevX = NaN;
    // Starting replaces a lap in progress, and the cancel that goes with it settles the place:
    // the grid is set up after that.
    ctx.activities.start(ACTIVITY, { countdown: 3 });
    phase = 'grid';
    standing = true;
    hold(true);
    ctx.activities.setStatus('Wait for green');
  };

  const off = [
    ctx.events.on('activity:start', ({ id }) => {
      if (id !== ACTIVITY) return;
      phase = 'lap';
      shortOfLine = standing;
      offLine = 0;
      standing = false;
      hold(false);
      green = 1.6;
      openLap();
    }),
    ctx.events.on('activity:cancel', ({ id }) => {
      if (id === ACTIVITY) settle();
    }),
    ctx.events.on('activity:finish', (outcome) => {
      if (outcome.id !== ACTIVITY) return;
      laps++;
      if (outcome.improved) {
        // The ghost is always the record lap; a record too long to record leaves none.
        best = recorder.toLap(outcome.value, splits);
        if (best) saveGhost(best);
        else clearGhost();
      }
      result = {
        time: formatResult(def, outcome.value),
        medal: outcome.medal,
        delta: outcome.previous === null ? null : outcome.value - outcome.previous,
        // As on the HUD: a first lap is only a record worth announcing if it earned a medal.
        record: outcome.improved && (outcome.previous !== null || outcome.medal !== null),
      };
      flash = RESULT_SECONDS;
      settle();
      refresh();
    }),
    ctx.events.on('activity:records', () => {
      if (ctx.activities.record(ACTIVITY).best === null) {
        best = null;
        clearGhost();
        if (ghost) ghost.visible = false;
        result = null;
        flash = 0;
      }
      refresh();
    }),
    ctx.events.on('rover:respawn', ({ cause }) => {
      if (ctx.activities.current?.def.id !== ACTIVITY) return;
      ctx.activities.cancel(cause === 'reset' ? 'Rover reset' : cause === 'range' ? 'Rover recalled from the rim' : 'Rover recalled');
    }),
  ];

  props.beacon(
    {
      id: 'circuit-start',
      position: new THREE.Vector3(worldX(SPOT.beacon.u), 0, worldZ(SPOT.beacon.v)),
      radius: 3.4,
      prompt: 'Standing start',
      card,
      onFocus: refresh,
      onActivate: standingStart,
    },
    { color, radius: 1.9 },
  );

  /** Did the move from the previous position to (x, z) cross `line` forwards, within `reach` of its middle? */
  const crossed = (line: Line, x: number, z: number, reach: number): number => {
    const before = along(line, prevX, prevZ);
    const now = along(line, x, z);
    if (before >= 0 || now < 0 || Math.abs(across(line, x, z)) > reach) return -1;
    // The share of the move that came after the line.
    return now / (now - before);
  };

  const debug = {
    lapLength: LAP_LENGTH,
    lineS: LINE_S,
    gates: GATE_S,
    /** World pose of the centre-line `s` metres round the lap, `side` metres to the right. */
    poseAt: (s: number, side = 0): TrackPose => poseAt(s, side, { x: 0, z: 0, tx: 0, tz: 1, k: 0 }),
    get phase(): string {
      return phase;
    },
    get nextGate(): number {
      return nextGate;
    },
    get missed(): boolean {
      return missed;
    },
    get laps(): number {
      return laps;
    },
    get ghost(): { time: number; samples: number; visible: boolean } | null {
      return best ? { time: best.time, samples: best.count, visible: Boolean(ghost?.visible) } : null;
    },
    get paintTriangles(): number {
      return paint.triangles;
    },
    /** The chevron board rows (where each stands, and its break handle), then the fingerposts' handles. */
    chevrons: furniture.chevrons.map((row, i) => ({ x: row.x, z: row.z, heading: row.heading, halfWidth: row.halfWidth, handle: furnitureBreaks[i] })),
    breaks: furnitureBreaks,
  };
  group.userData.debug = debug;

  return {
    fixedUpdate(dt) {
      const rover = roverOf();
      if (!rover) return;
      const { x, y, z } = rover.position;

      if (shortOfLine) {
        const run = ctx.activities.current;
        if (run && run.def.id === ACTIVITY && run.phase === 'running') {
          // Let go on green, but not on the lap yet: the clock waits at zero for the line.
          ctx.activities.addTime(-run.time);
          offLine += dt;
          if (offLine > GRID_LIMIT) ctx.activities.cancel('Lap abandoned');
        }
      }

      for (let i = 0; i < pads.length; i++) {
        const pad = pads[i];
        if (pad.rest > 0) {
          pad.rest -= dt;
          continue;
        }
        if (y < 2.4 && Math.abs(along(pad.line, x, z)) < BOOST_PAD.along / 2 + 0.7 && Math.abs(across(pad.line, x, z)) < BOOST_PAD.across / 2 + 0.4) {
          pad.rest = PAD_REST;
          rover.refillBoost();
          play('collect');
        }
      }

      since += dt;
      const first = Number.isNaN(prevX);
      const moved = first || x !== prevX || z !== prevZ;
      if (!moved) {
        if (phase === 'lap') idle += dt;
        if (phase === 'lap' && idle > IDLE_SECONDS) ctx.activities.cancel('Lap abandoned');
        return;
      }
      const jumped = first || Math.hypot(x - prevX, z - prevZ) > TELEPORT;
      const span = since;
      since = 0;

      if (!jumped) {
        const run = ctx.activities.current;
        if (phase === 'lap' && run && run.def.id === ACTIVITY && run.phase === 'running') {
          // The next gate, then any later one crossed out of turn.
          if (nextGate < gateCount && crossed(GATE_LINES[nextGate], x, z, GATE_REACH) >= 0) {
            const sector = SECTORS.findIndex((entry) => entry.gate === nextGate);
            if (sector >= 0) {
              splits[sector] = run.time;
              ctx.activities.split(SECTORS[sector].label, best && best.splits[sector] !== undefined ? run.time - best.splits[sector] : undefined);
            }
            nextGate++;
            missed = false;
            gates.show(nextGate, false);
            status();
          } else if (!missed) {
            for (let i = nextGate + 1; i < gateCount; i++) {
              if (crossed(GATE_LINES[i], x, z, GATE_REACH) < 0) continue;
              missed = true;
              gates.show(nextGate, true);
              status();
              ctx.events.emit('ui:notice', { text: 'Missed a checkpoint. Go back to the bright gate, or cross the start line for a new lap.' });
              break;
            }
          }

          const f = crossed(START_LINE, x, z, GANTRY.postX - 0.5);
          if (f >= 0) {
            const overshoot = Math.min(run.time, f * span);
            if (shortOfLine) {
              // The standing start reaches the line: its lap, clock and ghost begin here.
              shortOfLine = false;
              ctx.activities.addTime(f * span - run.time);
              openLap();
            } else if (nextGate >= gateCount) {
              ctx.activities.finish(run.time - overshoot);
              startFlying(overshoot);
            } else if (run.time > 2) {
              // A lap that skipped gates does not count; the next one starts here and now.
              ctx.activities.cancel('Missed a checkpoint');
              startFlying(overshoot);
            }
          }
        } else if (phase === 'free' && !run && ctx.state.zone === 'circuit') {
          const f = crossed(START_LINE, x, z, GANTRY.postX - 0.5);
          if (f >= 0 && rover.speed > 1.5) startFlying(f * span);
        }

        for (let i = 0; i < gateCount; i++) {
          const line = GATE_LINES[i];
          const before = along(line, prevX, prevZ);
          const now = along(line, x, z);
          if (before >= 0 === now >= 0 || Math.abs(across(line, x, z)) > GATE_REACH) continue;
          if (now > before) wrongWay = 0;
          else if (++wrongWay === 2) ctx.events.emit('ui:notice', { text: 'Wrong way. The lap runs the other way round: follow the arrows.' });
        }
      }
      prevX = x;
      prevZ = z;

      if (phase === 'lap') {
        const run = ctx.activities.current;
        if (!run || run.def.id !== ACTIVITY) {
          settle();
          return;
        }
        idle = Math.abs(rover.speed) < 1.5 ? idle + span : 0;
        if (idle > IDLE_SECONDS) ctx.activities.cancel('Lap abandoned');
        else if (run.time > LAP_LIMIT) ctx.activities.cancel('Out of time');
        else recorder.step(span, x, y, z, rover.heading);
      }
    },

    update(dt, elapsed) {
      props.update(dt, elapsed);
      gates.update(elapsed);

      const run = ctx.activities.current;
      const mine = run && run.def.id === ACTIVITY ? run : null;

      // Start lights: they fill up red through the countdown and turn green at the start.
      if (green > 0) green -= dt;
      if (mine && mine.phase === 'countdown') setLamps(Math.min(GANTRY.lights, 1 + Math.floor((1 - mine.countdown / 3) * GANTRY.lights)), PALETTE.danger, 2.2);
      else if (green > 0) setLamps(GANTRY.lights, PALETTE.turf, 2);
      else setLamps(GANTRY.lights, color, mine ? 1.1 : 0.6);

      // The visitor's "Ghost runs" switch (core/ghosts/store.ts) hides this ghost with the rest; turned on again, it is back with the next lap.
      if (ghost && ghost.visible && best) ghost.visible = ghostsShown() && mine !== null && poseGhost(best, mine.time, ghost);

      if (flash > 0) {
        flash -= dt;
        if (flash <= 0) refresh();
      }

      const pulse = still ? 0.5 : 0.5 + 0.5 * Math.sin(elapsed * 3.2);
      for (let i = 0; i < pads.length; i++) pads[i].material.color.copy(padTint).multiplyScalar(pads[i].rest > 0 ? 0.35 : 1.25 + 0.5 * pulse);
    },

    dispose() {
      ctx.interactions.remove('circuit-garage');
      for (const stop of off) stop();
      if (ctx.activities.current?.def.id === ACTIVITY) ctx.activities.cancel('Closed');
      hold(false);
      if (ghost) (ghost.userData.dispose as (() => void) | undefined)?.();
      ghost = null;
      gates.dispose();
      for (const pad of pads) pad.material.dispose();
      padGeometry.dispose();
      lamps.removeFromParent();
      lamps.dispose();
      lampGeometry.dispose();
      lampMaterial.dispose();
      titleBack.removeFromParent();
      readoutMesh.removeFromParent();
      readoutGeometry.dispose();
      readoutMaterial.dispose();
      readout.dispose();
      screenGeometry.dispose();
      screenMaterial.dispose();
      board.dispose();
      // While the colliders still exist: a row lying broken is stood up before it is forgotten.
      // (The fingerposts' handles belong to the prop set, which removes them itself.)
      for (let i = 0; i < chevronCount; i++) furnitureBreaks[i].remove();
      furniture.dispose(ctx);
      paint.dispose();
      delete group.userData.debug;
      props.dispose();
    },
  };
}
