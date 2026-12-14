/**
 * THE GYM: the outpost's open-air training yard, where rovers come to get strong.
 *
 *   left          THE SLED LANE   a weighted sled on a 20 m lane, the chalkboard at its far end
 *   left of mid   JUMP BOXES      three platforms to hop up in turn, a prize light over the top one
 *   straight on   the free-weights floor (tractor tyre, weight plates, kettlebells) and THE RIG:
 *                 a tall yellow mast (the landmark) with two punch bags on its lower arm
 *   right         THE AGILITY COURT   lines at 5, 10 and 15 m for a shuttle run
 *   right, near   the trainer bot with a note about the owner, the dumbbell rack, the water tank
 *
 * Positions are in the gym frame of gym/frame.ts: `f` metres into the yard from its centre
 * along the arrival direction, `r` metres to the right.
 *
 * THE SLED is the heart of the place. It is a 200 kg body that slides on the yard's plane (its
 * height and tilt are locked, so it can neither tip nor climb the rover), and its resistance is
 * applied here rather than left to contact friction: a steady drag plus one that grows with
 * speed, so a rover at full throttle settles at a walking pace instead of running away with
 * it, and runners that kill sideways slip, so it goes where it is pointed. During a run the
 * lane guides it back to its centre line (the rails are paint), and where a run ends "again"
 * is one key away.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { PALETTE } from '../../config';
import { formatResult } from '../../core/activities';
import { carveBreakable } from '../breakage';
import { glow } from '../materials';
import { createPropSet, headingTo, makeBillboard, makeGateway, makePylon, makeTank, paintMaterial, spawnProp } from '../props';
import { makeLabel } from '../text';
import type { ActivityDef, AudioSystem, BreakableHandle, CardData, DynamicHandle, GameContext, GameEvents, Interactable, RoverSystem, SfxName, System } from '../../types';
import { makeChalkboard, type BoardRow } from './gym/board';
import { makeBag, makeBarbell, makeDumbbell, makeKettlebell, makePlate, makeSled, makeTyre, PLATE, TYRE, type Equipment } from './gym/equipment';
import { BOARD, BOT, BOXES, CENTER_X, CENTER_Z, COURT, GATE_F, H0, LANE, RACK, RIG, ZONE, acrossOf, alongOf, at, worldX, worldZ } from './gym/frame';
import { makeGroundText } from './gym/groundtext';
import { LooseSet, type Loose } from './gym/loose';
import { LAMP, Scenery, buildBot, buildBoxes, buildCourt, buildLamp, buildLane, buildPlaza, buildRack, buildRig, type Pole, type Solid } from './gym/scenery';

const SLED_ID = 'gym.sled';
const SHUTTLE_ID = 'gym.shuttle';

/**
 * How the sled slides. Most of its resistance grows with speed, so boost buys less than it
 * does on open ground and the push is a grind, not a sprint. Measured with real key presses
 * and the rover as tuned (260 kg; 7.2 m/s² of drive, 10.5 for the 3.6 s a full boost lasts):
 * from the start mark the rover reaches the sled at 7 m/s, the two drop to 3.7 and it is then
 * pushed at a steady 2.6 m/s, 4.2 while the boost lasts. The 20 m take 8.2 s without boost and
 * 6.4 s with it (from "go" or saved for the second half alike), 8.8 s with a late start, 9.4 s
 * after one long swerve and 11.6 to 12.7 s steering left and right all the way. The yard has
 * no room for a longer lane (the south-west road comes in behind the sled, the far end is at
 * the edge of the level ground), so the length of a run is set here.
 */
const SLIDE = {
  mass: 200,
  /** Steady drag along the runners, m/s². */
  drag: 2.2,
  /** Drag that grows with speed, 1/s. */
  viscous: 2.8,
  /** How fast sideways slip dies, 1/s. */
  side: 10,
  /** Steady drag on turning, rad/s², on top of the body's angular damping. */
  yawDrag: 1.5,
  yawDamping: 4,
} as const;

/**
 * The lane's hand on the sled during a run. The rails are paint, so this is what keeps a push
 * with ordinary steering wobble in the lane: while the sled moves down the lane it is turned to
 * run back towards the centre line, and eased sideways towards it. A rover leaning on one
 * corner turns it harder than this does, and it does nothing for a sled shoved from the side,
 * so a determined shove still sends it out.
 */
const GUIDE = {
  /** Heading towards the centre line asked for per metre off it, radians, and the most of it. */
  aim: 0.14,
  maxAim: 0.32,
  /** How fast the heading error is closed (1/s), and how firmly the sled follows the guide (1/s). */
  turn: 4,
  grip: 7,
  /** Sideways speed towards the centre line per metre off it (1/s), and the most of it, m/s. */
  pull: 0.6,
  maxPull: 0.9,
} as const;

/** Half the rover's length: a line is "touched" when its nose (or tail) reaches it. */
const ROVER_REACH = 1.3;
const SHUTTLE_IDLE = 20;
const SLED_IDLE = 6;

/** "Again" where a run ended: how long it is offered, how near, and how long it rides along with a rover still rolling. */
const RETRY = { seconds: 40, radius: 4, ride: 3 } as const;

/** Slower than this a rover touching a punch bag is leaning on it, not hitting it. m/s. */
const BAG_HIT_SPEED = 1.5;

const TYRE_DAMPING = 0.7;
/**
 * The tyre flip. A rover about to ram the tyre at `minSpeed` or more sends it `up` (m/s, five
 * metres in this gravity) and `drift` (m/s) to one side with half a turn, and it lands `air`
 * seconds later. It leaves `lead` seconds BEFORE the rover would touch it: struck first, it
 * rides off on the rover's nose and comes down on edge, or is driven into the ground. By the
 * time the rover is under it, its rims are above the roof, also on boost.
 */
const TYRE_POP = { minSpeed: 4, up: 9, drift: 1.5, air: 2.3, lead: 0.15 } as const;
/** How near the rover has to be before the tyre takes any notice of it: the two radii plus a boosted `lead`. m. */
const TYRE_WATCH = 6.5;
/** What a real contact of the two reports per m/s of closing speed, newtons: for the thump of the staged one. */
const TYRE_THUMP = 2200;

const DIM = 0.7;
const LIT = 2.1;

type Mode = 'free' | 'sled' | 'shuttle';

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

export function createGymZone(ctx: GameContext): System {
  const detail = ctx.quality.settings.detail;
  const rich = detail >= 0.6;
  const sides = detail >= 0.9 ? 14 : rich ? 10 : 8;
  const still = ctx.reducedMotion;
  const color = ZONE.color;
  const R = ctx.rapier;
  const world = ctx.physics.world;

  const props = createPropSet(ctx, 'gym');
  const groundY = ctx.terrain.heightAt(CENTER_X, CENTER_Z);
  const frame = new THREE.Group();
  frame.name = 'gym-frame';
  frame.position.set(CENTER_X, groundY, CENTER_Z);
  frame.rotation.y = H0;
  props.group.add(frame);
  frame.updateMatrixWorld(true);
  const frameQuat = frame.quaternion.clone();

  const play = (name: SfxName, opts?: { volume?: number; rate?: number }): void => {
    // The audio system is installed after the zones, and may have failed to start.
    (ctx.audio as AudioSystem | undefined)?.play(name, opts);
  };
  const notice = (text: string): void => ctx.events.emit('ui:notice', { text });

  /* ---------------------------------------------------------- still parts */

  const statics: RAPIER.Collider[] = [];
  const solid: Solid = (f, r, y0, y1, halfF, halfR, friction = 0.8) => {
    statics.push(
      ctx.physics.addStatic(R.ColliderDesc.cuboid(halfR, (y1 - y0) / 2, halfF), {
        position: { x: worldX(f, r), y: groundY + (y0 + y1) / 2, z: worldZ(f, r) },
        rotation: frameQuat,
        friction,
      }),
    );
  };
  const pole: Pole = (f, r, radius, height) => {
    statics.push(
      ctx.physics.addStatic(R.ColliderDesc.cylinder(height / 2, radius), {
        position: { x: worldX(f, r), y: groundY + height / 2, z: worldZ(f, r) },
        friction: 0.6,
      }),
    );
  };

  const scenery = new Scenery();
  const signals = scenery.signals;
  const groundText = makeGroundText(PALETTE.trim);

  buildLane(scenery, groundText, solid);
  buildCourt(scenery, groundText, solid);
  buildBoxes(scenery, groundText, solid);
  buildRig(scenery, solid);
  buildRack(scenery, solid);
  buildPlaza(scenery, -2.5, 0);
  // The trainer faces the pad its note is read from.
  const notePad = { f: -6.6, r: 8.2 };
  buildBot(scenery, pole, Math.atan2(BOT.r - notePad.r, notePad.f - BOT.f));
  /** The yard lamps: [f, r]. */
  const lampSpots = [[4.6, 22.5], [-4.6, 22.5], [-9.2, -21.6], [-21.2, -15.8]] as const;
  for (const [f, r] of lampSpots) buildLamp(scenery, f, r);

  const spawnPoint = ZONE.spawn;
  const gateX = worldX(GATE_F, 0);
  const gateZ = worldZ(GATE_F, 0);
  const gate = props.place(makeGateway({ label: ZONE.name, sublabel: ZONE.subtitle, color, span: 12, height: 7 }), {
    x: gateX,
    z: gateZ,
    heading: headingTo(gateX, gateZ, spawnPoint.x, spawnPoint.z),
  });
  scenery.bake(gate, frame);

  const tank = props.place(makeTank({ radius: 1.2, height: 3.4, color }), { x: worldX(RACK.f, RACK.r + 1.5), z: worldZ(RACK.f, RACK.r + 1.5), heading: H0 + Math.PI / 2 });
  scenery.bake(tank, frame);

  const chalk = makeChalkboard(color);
  const board = props.place(makeBillboard({ width: 5, height: 2.8125, clearance: 1.5, color, texture: chalk.texture }), {
    x: worldX(BOARD.f, BOARD.r),
    z: worldZ(BOARD.f, BOARD.r),
    heading: H0 + Math.PI,
  });
  scenery.bake(board.object, frame);

  // The zone name on a banner under the rig's upper arm, readable from both sides.
  const banner = makeLabel(ZONE.name.toUpperCase(), {
    height: 1.5,
    plate: color,
    color: PALETTE.trim,
    weight: 700,
    letterSpacing: 0.1,
    padding: [0.7, 0.16],
    plateRadius: 0.06,
    doubleSided: true,
    fontSize: 128,
  });
  banner.object.scale.setScalar(Math.min(1, 7.6 / banner.width));
  banner.object.position.set(...at(RIG.f - 0.42, RIG.r, RIG.bannerY));
  banner.object.rotation.y = Math.PI;
  frame.add(banner.object);

  scenery.build(frame);
  const textMesh = groundText.build();
  if (textMesh) frame.add(textMesh);

  // The yard lamps are street furniture: rammed, each snaps off its foot and falls. They are
  // drawn in the merged meshes, so each is cut out of those when it breaks; its collider is
  // made here, for the breakables service to switch off and on.
  const lampColliders: RAPIER.Collider[] = [];
  const lampBreaks: BreakableHandle[] = [];
  const lampMeshes = [scenery.structures, scenery.glowMesh(LAMP.color, LAMP.glow)].filter((mesh): mesh is THREE.Mesh => mesh !== null);
  // What falls is everything above the foot; its shapes are measured from its middle.
  const lampCut = groundY + LAMP.foot + 0.01;
  const lampTop = groundY + LAMP.height + 0.2;
  const lampMiddle = (lampCut + lampTop) / 2;
  for (const [f, r] of lampSpots) {
    const x = worldX(f, r);
    const z = worldZ(f, r);
    const post = ctx.physics.addStatic(R.ColliderDesc.cylinder(LAMP.height / 2, LAMP.radius), {
      position: { x, y: groundY + LAMP.height / 2, z },
      friction: 0.6,
    });
    lampColliders.push(post);
    lampBreaks.push(
      carveBreakable(ctx, {
        kind: 'post',
        lit: true,
        meshes: lampMeshes,
        // Wide enough for the hood whichever way the yard is turned; nothing else stands this close.
        region: { x, z, halfX: 0.5, halfZ: 0.5, y0: groundY - 0.05, y1: lampTop },
        stumpTop: lampCut,
        colliders: [post],
        radius: 0.45,
        height: LAMP.height,
        // The shaft, and the hood that keeps the fallen head off the ground.
        shapes: () => [
          prism(R, 0.09, lampCut + 0.1 - lampMiddle, groundY + LAMP.height - 0.45 - lampMiddle, 6),
          prism(R, 0.4, groundY + LAMP.height - 0.42 - lampMiddle, groundY + LAMP.height + 0.06 - lampMiddle, 8),
        ],
      }),
    );
  }
  /** A run starts with every lamp standing: nothing lies across a mark, the lane or the court. */
  const standLamps = (): void => {
    for (const handle of lampBreaks) handle.restore();
  };

  // The prize light over the top box.
  const topBox = BOXES.heights.length - 1;
  const topBoxF = BOXES.from + (topBox + 0.5) * BOXES.length;
  const topBoxY = BOXES.heights[topBox];
  const prizeGeometry = new THREE.OctahedronGeometry(0.42, 0);
  prizeGeometry.scale(1, 1.4, 1);
  const prizeMaterial = glow(color, 1).clone();
  const prize = new THREE.Mesh(prizeGeometry, prizeMaterial);
  prize.position.set(...at(topBoxF, BOXES.r, topBoxY + 2.5));
  frame.add(prize);
  const prizeTint = new THREE.Color(color);
  const prizeWon = new THREE.Color(PALETTE.accent2);

  /* ---------------------------------------------------------- loose parts */

  const paint = paintMaterial();
  const loose = new LooseSet(ctx, props.group, paint, CENTER_X, CENTER_Z, ZONE.radius + 1.5, groundY);
  const geometries: THREE.BufferGeometry[] = [];

  const keep = (equipment: Equipment): Equipment => {
    geometries.push(equipment.geometry);
    return equipment;
  };

  interface SpawnOptions {
    y?: number;
    /** Turn to the right of the arrival direction, radians. */
    bearing?: number;
    scale?: number;
    mass: number;
    friction?: number;
    restitution?: number;
    linearDamping?: number;
    angularDamping?: number;
    lull?: boolean;
    shadow?: boolean;
  }

  const spawn = (kind: string, equipment: Equipment, f: number, r: number, o: SpawnOptions): Loose => {
    const object = new THREE.Object3D();
    object.position.set(worldX(f, r), groundY + (o.y ?? 0) + 0.02, worldZ(f, r));
    object.rotation.y = H0 - (o.bearing ?? 0);
    if (o.scale !== undefined) object.scale.setScalar(o.scale);
    ctx.scene.add(object);
    const handle = ctx.physics.addDynamic(object, equipment.colliders(R, o.scale ?? 1), {
      mass: o.mass,
      friction: o.friction ?? 0.7,
      restitution: o.restitution ?? 0.1,
      linearDamping: o.linearDamping ?? 0.12,
      angularDamping: o.angularDamping ?? 0.9,
      impact: 'metal',
    });
    return loose.add(kind, equipment.geometry, handle, { lull: o.lull, shadow: o.shadow });
  };

  // The rack: three giant dumbbells and a barbell, handles pointing at the wall.
  const dumbbell = keep(makeDumbbell(sides));
  const rackR = RACK.r - 2.2;
  for (const f of [-15.6, -13, -10.6]) spawn('dumbbell', dumbbell, f, rackR, { mass: 36, lull: true });
  spawn('barbell', keep(makeBarbell(sides)), -8.6, rackR - 0.2, { mass: 60, lull: true });

  const kettlebell = keep(makeKettlebell(sides));
  [[11.6, 5.8, 0.3], [12.9, 6.3, -0.4], [14.2, 5.8, 0.9]].forEach(([f, r, bearing]) => spawn('kettlebell', kettlebell, f, r, { mass: 16, bearing, lull: true }));

  // A stack of plates, biggest at the bottom, to knock over.
  const plate = keep(makePlate(sides));
  let stackY = 0;
  for (let i = 0; i < 6; i++) {
    const scale = 1.16 - i * 0.075;
    spawn('plate', plate, 12.5, -3, { y: stackY, scale, mass: 9 * scale * scale, bearing: i * 0.5, lull: true, shadow: i === 0 || rich });
    stackY += PLATE.height * scale + 0.004;
  }

  const tyre = spawn('tyre', keep(makeTyre(sides)), 8.5, 0.5, { mass: 42, friction: 0.85, restitution: 0.25, angularDamping: TYRE_DAMPING, lull: true });
  ctx.physics.watchImpacts(tyre.handle.body.collider(0), 'soft');

  // Cones at both ends of the lines to touch. None at the start line: the road from the north comes in past it.
  const coneColor = PALETTE.accent;
  for (const d of COURT.lines) {
    for (const side of [-1, 1]) {
      const cone = makePylon({ color: coneColor });
      const f = COURT.start + d;
      const r = COURT.r + side * (COURT.half + 0.55);
      cone.position.set(worldX(f, r), groundY + 0.02, worldZ(f, r));
      cone.scale.setScalar(1.25);
      ctx.scene.add(cone);
      const mesh = cone.children[0] as THREE.Mesh;
      mesh.visible = false;
      loose.add('cone', mesh.geometry, spawnProp(ctx, cone), { shadow: rich });
    }
  }
  loose.build();

  // The sled: its own mesh, and a body that only slides and turns on the yard's plane.
  const sledShape = keep(makeSled(sides));
  const sledMesh = new THREE.Mesh(sledShape.geometry, paint);
  sledMesh.name = 'gym-sled';
  sledMesh.castShadow = true;
  sledMesh.receiveShadow = true;
  const sledHomeX = worldX(LANE.home, LANE.r);
  const sledHomeZ = worldZ(LANE.home, LANE.r);
  sledMesh.position.set(sledHomeX, groundY + 0.02, sledHomeZ);
  sledMesh.rotation.y = H0;
  ctx.scene.add(sledMesh);
  const sled = ctx.physics.addDynamic(sledMesh, sledShape.colliders(R), {
    mass: SLIDE.mass,
    friction: 0.6,
    restitution: 0,
    linearDamping: 0,
    angularDamping: SLIDE.yawDamping,
    impact: 'metal',
  });
  sled.body.setEnabledTranslations(true, false, true, false);
  sled.body.setEnabledRotations(false, true, false, false);

  // Punch bags: each hangs from the rig's lower arm on a ball joint and swings like a real one.
  interface Bag {
    handle: DynamicHandle;
    collider: RAPIER.Collider;
    anchor: RAPIER.RigidBody;
    mesh: THREE.Mesh;
    calm: number;
    /** Seconds until another hit counts. */
    cool: number;
  }
  const pivotY = groundY + RIG.armY - 0.36;
  const bags: Bag[] = [-1, 1].map((side) => {
    const shape = keep(makeBag(sides, side < 0 ? PALETTE.danger : PALETTE.accent));
    const mesh = new THREE.Mesh(shape.geometry, paint);
    mesh.name = 'gym-bag';
    mesh.castShadow = true;
    const x = worldX(RIG.f, RIG.r + side * RIG.bagReach);
    const z = worldZ(RIG.f, RIG.r + side * RIG.bagReach);
    mesh.position.set(x, pivotY, z);
    mesh.rotation.y = H0 + Math.PI;
    ctx.scene.add(mesh);
    const handle = ctx.physics.addDynamic(mesh, shape.colliders(R), {
      mass: 26,
      friction: 0.5,
      restitution: 0.1,
      // The swing is mostly the bag's centre moving, so this is what lets it die down in about ten seconds.
      linearDamping: 0.6,
      angularDamping: 0.8,
      impact: 'soft',
    });
    const anchor = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(x, pivotY, z));
    world.createImpulseJoint(R.JointData.spherical({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }), anchor, handle.body, false);
    return { handle, collider: handle.body.collider(0), anchor, mesh, calm: 0, cool: 0 };
  });

  /* ----------------------------------------------------------- the board */

  const reps = { bags: 0, flips: 0, boxes: 0 };
  const defs: ActivityDef[] = [
    // Sled: see SLIDE for the measured times. Gold needs the boost and a straight push, silver a
    // straight push without it (started late, even), bronze is a push that wobbled all the way down.
    { id: SLED_ID, zone: 'gym', title: 'Sled push', kind: 'time', medals: [6.8, 9, 13] },
    // Shuttle, measured with real key presses: 17.3 s flat out, backing up from each line or
    // turning round at it alike (16.7 s backing up on boost; boost hurts whoever turns round,
    // 19.6 s). A hesitant run with a late start and a rest at every line took 28.6 s backing
    // up and 42.4 s turning round: bronze covers both.
    { id: SHUTTLE_ID, zone: 'gym', title: 'Shuttle run', kind: 'time', medals: [20, 28, 44] },
  ];
  for (const def of defs) ctx.activities.register(def);

  const rowFor = (def: ActivityDef): BoardRow => {
    const record = ctx.activities.record(def.id);
    const [gold, silver, bronze] = def.medals ?? [0, 0, 0];
    const target =
      record.medal === 'gold'
        ? 'gold standard'
        : record.medal === 'silver'
          ? `gold at ${formatResult(def, gold)}`
          : record.medal === 'bronze'
            ? `silver at ${formatResult(def, silver)}`
            : `bronze at ${formatResult(def, bronze)}`;
    return { title: def.title, best: record.best === null ? null : formatResult(def, record.best), medal: record.medal, target };
  };
  let boardDirty = true;
  let boardWait = 0;
  const showBoard = (): void => {
    chalk.show({
      rows: defs.map(rowFor),
      reps: [
        { label: 'Bag hits', value: reps.bags },
        { label: 'Tyre flips', value: reps.flips },
        { label: 'Top box', value: reps.boxes },
      ],
    });
  };

  /* --------------------------------------------------------------- cards */

  const kicker = `${ZONE.name} · ${ZONE.subtitle}`;
  const factsFor = (def: ActivityDef): { label: string; value: string }[] => {
    const record = ctx.activities.record(def.id);
    const [gold, , bronze] = def.medals ?? [0, 0, 0];
    return [
      { label: 'Your best', value: record.best === null ? 'Not set yet' : formatResult(def, record.best) },
      { label: 'Gold', value: formatResult(def, gold) },
      { label: 'Bronze', value: formatResult(def, bronze) },
    ];
  };
  const sledCard: CardData = {
    kicker,
    title: defs[0].title,
    body: 'Shove the weighted sled 20 metres down the lane. The clock stops when its nose crosses the chequered line.',
    facts: factsFor(defs[0]),
    tags: ['Timed', 'Strength'],
    accent: color,
  };
  const shuttleCard: CardData = {
    kicker,
    title: defs[1].title,
    body: 'Touch the 5 metre line and come back, then the 10, then the 15. The clock stops when you are back behind the start line for the third time.',
    facts: factsFor(defs[1]),
    tags: ['Timed', 'Agility'],
    accent: color,
  };
  const refreshRecords = (): void => {
    sledCard.facts = factsFor(defs[0]);
    shuttleCard.facts = factsFor(defs[1]);
    boardDirty = true;
  };

  // The trainer's note: whatever the owner's history says about sport.
  const sport = ctx.content.experience.find((item) => /athlet|football|swim|sport/i.test(`${item.title} ${item.org} ${item.note}`));
  const noteCard: CardData = sport
    ? {
        kicker: "Trainer's note",
        title: sport.title,
        body: `${sport.note} Trainer's verdict on ${ctx.content.owner.name}: knows what a hard session feels like.`,
        facts: [
          { label: 'Sport', value: sport.org },
          { label: 'When', value: sport.period },
        ],
        tags: ['Athlete'],
        accent: color,
      }
    : {
        kicker: "Trainer's note",
        title: 'Train like it is low gravity',
        body: 'Everything weighs less up here, so there is no excuse for skipping the warm-up. Push the sled, run the lines, hit the bags, and write your own numbers on the board.',
        accent: color,
      };

  /* ------------------------------------------------------------ the runs */

  let mode: Mode = 'free';
  let holding = false;
  /** Seconds until the lights go back to idle after a run. */
  let lightsIn = 0;
  /** Seconds until the sled is carried back to its mark; 0 when it is not due. */
  let sledHomeIn = 0;
  let sledStray = 0;
  const sledRun = { next: 1, metre: -1, idle: 0 };
  const shuttle = { leg: 0, idle: 0 };

  const hold = (on: boolean): void => {
    const rover = ctx.rover as RoverSystem | undefined;
    if (!rover) return;
    if (on) {
      rover.setHeld(true);
      holding = true;
    } else if (holding) {
      rover.setHeld(false);
      holding = false;
    }
  };

  const idleLights = (): void => {
    for (let d = 5; d <= LANE.length; d += 5) signals.set(`sled${d}`, color, DIM);
    for (const d of [0, ...COURT.lines]) signals.set(`line${d}`, color, DIM);
  };
  idleLights();

  const sledAtHome = (): boolean => {
    const t = sled.body.translation();
    return (t.x - sledHomeX) ** 2 + (t.z - sledHomeZ) ** 2 < 0.04;
  };

  /** Carry the sled back to its mark, unless the rover is standing there. */
  const homeSled = (): boolean => {
    const rover = ctx.rover as RoverSystem | undefined;
    if (rover && (rover.position.x - sledHomeX) ** 2 + (rover.position.z - sledHomeZ) ** 2 < 3.6 * 3.6) return false;
    sled.reset({ asleep: true });
    sledStray = 0;
    return true;
  };

  /** A run of ours is over, however it ended: back to free play. */
  const endRun = (finished: boolean): void => {
    if (mode === 'free') return;
    const was = mode;
    mode = 'free';
    hold(false);
    if (finished) {
      lightsIn = 3;
      if (was === 'sled') {
        for (let d = 5; d <= LANE.length; d += 5) signals.set(`sled${d}`, PALETTE.accent2, LIT);
        sledHomeIn = 3;
      } else {
        for (const d of [0, ...COURT.lines]) signals.set(`line${d}`, PALETTE.accent2, LIT);
      }
    } else {
      lightsIn = 0;
      idleLights();
      if (was === 'sled') sledHomeIn = 0.4;
    }
  };

  const inLane = (x: number, z: number): boolean => {
    const f = alongOf(x, z);
    return Math.abs(acrossOf(x, z) - LANE.r) < LANE.half + 1 && f > LANE.mark - 3 && f < LANE.buffer;
  };
  const inCourt = (x: number, z: number): boolean => {
    const f = alongOf(x, z);
    return Math.abs(acrossOf(x, z) - COURT.r) < COURT.half + 1.4 && f > COURT.start - 5 && f < COURT.start + 20;
  };

  /**
   * "Again", one key away from where a run ended: a prompt without a pad, offered for a while
   * after a finish or a cancel, and only if the rover is still at the lane (or the court) then.
   * It rides along until the rover has pulled up, and stays there.
   */
  interface Retry {
    offer(): void;
    withdraw(): void;
    update(dt: number, rover: RoverSystem): void;
  }
  const makeRetry = (id: string, prompt: string, start: () => void, near: (x: number, z: number) => boolean): Retry => {
    const item: Interactable = { id, position: new THREE.Vector3(), radius: RETRY.radius, prompt, yields: true, onActivate: start };
    let left = 0;
    let riding = 0;
    const withdraw = (): void => {
      if (left <= 0) return;
      left = 0;
      ctx.interactions.remove(id);
    };
    return {
      offer() {
        const rover = ctx.rover as RoverSystem | undefined;
        if (!rover || !near(rover.position.x, rover.position.z)) return;
        item.position.set(rover.position.x, groundY, rover.position.z);
        if (left <= 0) ctx.interactions.add(item);
        left = RETRY.seconds;
        riding = RETRY.ride;
      },
      withdraw,
      update(dt, rover) {
        if (left <= 0) return;
        if (riding > 0) {
          // Carried off (reset key, fast travel) or driven away: the offer does not follow.
          if (!near(rover.position.x, rover.position.z)) {
            withdraw();
            return;
          }
          item.position.set(rover.position.x, groundY, rover.position.z);
          riding = Math.abs(rover.speed) < 1.5 ? 0 : riding - dt;
        }
        left -= dt;
        if (left > 0) return;
        // Not from under a visitor who is about to press the key.
        if (ctx.interactions.focused === item) left = 1;
        else ctx.interactions.remove(id);
      },
    };
  };

  /** Is this activity counting down already? Then pressing its start pad again changes nothing. */
  const counting = (id: string): boolean => {
    const run = ctx.activities.current;
    return run !== null && run.def.id === id && run.phase === 'countdown';
  };

  const startSled = (): void => {
    const rover = ctx.rover as RoverSystem | undefined;
    if (!rover || counting(SLED_ID)) return;
    // Cancels whatever was running, a run of ours included; `endRun` has tidied up by the time this returns.
    ctx.activities.start(SLED_ID);
    sledRetry.withdraw();
    shuttleRetry.withdraw();
    standLamps();
    rover.teleport(worldX(LANE.mark, LANE.r), worldZ(LANE.mark, LANE.r), H0);
    loose.homeWhere(inLane);
    sled.reset({ asleep: true });
    hold(true);
    mode = 'sled';
    sledRun.next = 1;
    sledRun.metre = -1;
    sledRun.idle = 0;
    sledHomeIn = 0;
    lightsIn = 0;
    idleLights();
    signals.set(`sled${LANE.length}`, color, LIT);
    ctx.activities.setStatus('Push the sled over the 20 m line');
    play('whistle');
  };

  const shuttleStatus = (): void => {
    const d = COURT.lines[shuttle.leg >> 1];
    const out = shuttle.leg % 2 === 0;
    ctx.activities.setStatus(out ? `Touch the ${d} m line` : 'Back to the start line');
    for (const line of COURT.lines) signals.set(`line${line}`, line < d || (line === d && !out) ? PALETTE.accent2 : color, line < d || (line === d && !out) ? LIT : DIM);
    signals.set('line0', color, DIM);
  };

  const startShuttle = (): void => {
    const rover = ctx.rover as RoverSystem | undefined;
    if (!rover || counting(SHUTTLE_ID)) return;
    ctx.activities.start(SHUTTLE_ID);
    sledRetry.withdraw();
    shuttleRetry.withdraw();
    standLamps();
    rover.teleport(worldX(COURT.start - 1.4, COURT.r), worldZ(COURT.start - 1.4, COURT.r), H0);
    loose.homeWhere(inCourt);
    hold(true);
    mode = 'shuttle';
    shuttle.leg = 0;
    shuttle.idle = 0;
    lightsIn = 0;
    shuttleStatus();
    play('whistle');
  };

  const sledRetry = makeRetry('gym-sled-again', 'Push again', startSled, (x, z) => {
    const f = alongOf(x, z);
    return Math.abs(acrossOf(x, z) - LANE.r) < LANE.half + 4 && f > LANE.mark - 4 && f < LANE.buffer + 1;
  });
  const shuttleRetry = makeRetry('gym-shuttle-again', 'Run it again', startShuttle, (x, z) => {
    const s = alongOf(x, z) - COURT.start;
    return Math.abs(acrossOf(x, z) - COURT.r) < COURT.half + 4 && s > -12 && s < 20;
  });

  const _vel = { x: 0, y: 0, z: 0 };
  const _spin = { x: 0, y: 0, z: 0 };
  const sideDecay = Math.exp(-SLIDE.side / 60);

  /**
   * The sled's runners: drag along them, none of the slip across them, and a leash to the yard.
   * `guided` (a run is on) adds the lane's hand: see GUIDE.
   */
  const slideSled = (dt: number, guided: boolean): void => {
    const body = sled.body;
    if (body.isSleeping()) return;
    const t = body.translation();
    if ((t.x - CENTER_X) ** 2 + (t.z - CENTER_Z) ** 2 > (ZONE.radius - 3.4) ** 2) {
      // Its height is locked to the yard's level ground, so it must not be pushed off it.
      if (homeSled()) notice('The sled is back on its marks');
      return;
    }
    const q = body.rotation();
    const v = body.linvel();
    const yaw = 2 * Math.atan2(q.y, q.w);
    const dx = -Math.sin(yaw);
    const dz = -Math.cos(yaw);
    let along = v.x * dx + v.z * dz;
    let across = v.z * dx - v.x * dz;
    const cut = SLIDE.drag * dt;
    along = Math.abs(along) <= cut ? 0 : (along - Math.sign(along) * cut) * Math.exp(-SLIDE.viscous * dt);
    across = Math.abs(across) < 0.02 ? 0 : across * sideDecay;
    // How far right of the lane's centre line it is, and how much of the guide it gets: all of it
    // from 2 m/s down the lane, none standing still or backing up (the same turn would carry it out).
    const off = acrossOf(t.x, t.z) - LANE.r;
    const guide = guided ? THREE.MathUtils.clamp(along / 2, 0, 1) : 0;
    const follow = 1 - Math.exp(-GUIDE.grip * dt);
    if (guide > 0) across += (THREE.MathUtils.clamp(-GUIDE.pull * off, -GUIDE.maxPull, GUIDE.maxPull) - across) * guide * follow;
    _vel.x = along * dx - across * dz;
    _vel.z = along * dz + across * dx;
    body.setLinvel(_vel, false);
    let spin = body.angvel().y;
    const cutSpin = SLIDE.yawDrag * dt;
    spin = Math.abs(spin) <= cutSpin ? 0 : spin - Math.sign(spin) * cutSpin;
    if (guided) {
      // Right of the centre line it should point a little left, and the other way round.
      const turned = Math.atan2(Math.sin(yaw - H0), Math.cos(yaw - H0));
      const aim = THREE.MathUtils.clamp(GUIDE.aim * off, -GUIDE.maxAim, GUIDE.maxAim) * guide;
      spin += ((aim - turned) * GUIDE.turn - spin) * follow;
    }
    _spin.y = spin;
    body.setAngvel(_spin, false);
  };

  const stepSled = (dt: number): void => {
    const t = sled.body.translation();
    const travelled = alongOf(t.x, t.z) - LANE.home;
    if (Math.abs(acrossOf(t.x, t.z) - LANE.r) > LANE.half + 0.2 || travelled < -1.5) {
      ctx.activities.cancel('The sled left the lane');
      return;
    }
    while (sledRun.next * 5 < LANE.length && travelled >= sledRun.next * 5) {
      signals.set(`sled${sledRun.next * 5}`, PALETTE.accent2, LIT);
      ctx.activities.split(`${sledRun.next * 5} m`);
      sledRun.next++;
    }
    if (travelled >= LANE.length) {
      ctx.activities.finish();
      return;
    }
    const metre = Math.max(0, Math.floor(travelled));
    if (metre !== sledRun.metre) {
      sledRun.metre = metre;
      ctx.activities.setStatus(`${metre} m of ${LANE.length}`);
    }
    const v = sled.body.linvel();
    sledRun.idle = v.x * v.x + v.z * v.z < 0.09 ? sledRun.idle + dt : 0;
    if (sledRun.idle > SLED_IDLE) ctx.activities.cancel('The sled stood still for too long');
  };

  const stepShuttle = (dt: number, rover: RoverSystem): void => {
    const p = rover.position;
    const s = alongOf(p.x, p.z) - COURT.start;
    // Generous to the sides: whoever turns round instead of backing up swings wide of the court
    // (a tidy turn at 5 m/s came back over the start line 5.9 m off its middle).
    const onCourt = Math.abs(acrossOf(p.x, p.z) - COURT.r) <= COURT.half + 5;
    const out = shuttle.leg % 2 === 0;
    const d = COURT.lines[shuttle.leg >> 1];
    shuttle.idle += dt;
    if (onCourt && (out ? s + ROVER_REACH >= d : s - ROVER_REACH <= 0)) {
      shuttle.idle = 0;
      shuttle.leg++;
      if (out) {
        play('collect');
      } else {
        ctx.activities.split(`${d} m and back`);
        if (shuttle.leg >= COURT.lines.length * 2) {
          ctx.activities.finish();
          return;
        }
      }
      shuttleStatus();
    }
    if (shuttle.idle > SHUTTLE_IDLE) ctx.activities.cancel(`No line touched for ${SHUTTLE_IDLE} seconds`);
  };

  /* --------------------------------------------------------------- events */

  const tyreCollider = tyre.handle.body.collider(0);
  const tyreHomeX = tyre.handle.object.position.x;
  const tyreHomeZ = tyre.handle.object.position.z;
  let tyreCool = 0;
  /** The sidewall that was up when the tyre last lay at rest: 1 (as racked) or -1. */
  let tyreSide = 1;
  let tyreY = tyre.handle.object.position.y;
  /** Seconds the tyre has lain flat without rising or falling. */
  let tyreStill = 0;
  let onTopBox = false;
  let prizeGlow = 0;

  const hitBag = (bag: Bag, rover: RoverSystem): void => {
    const v = rover.velocity;
    // A bag swinging back into a parked rover is not a punch.
    if (bag.cool > 0 || v.x * v.x + v.z * v.z < BAG_HIT_SPEED * BAG_HIT_SPEED) return;
    bag.cool = 1.2;
    reps.bags++;
    boardDirty = true;
  };

  /**
   * Send the tyre up and over if the rover is ramming it hard enough while it lies flat on the
   * ground. `near`: only when the rover is about to touch it. Returns whether it went.
   */
  const ramTyre = (rover: RoverSystem, near: boolean): boolean => {
    if (tyreCool > 0) return false;
    const p = tyre.handle.object.position;
    const dx = p.x - rover.position.x;
    const dz = p.z - rover.position.z;
    if (dx * dx + dz * dz > TYRE_WATCH * TYRE_WATCH) return false;
    const q = tyre.handle.object.quaternion;
    const flat = Math.abs(1 - 2 * (q.x * q.x + q.z * q.z)) > 0.9;
    const v = rover.velocity;
    const speed = Math.hypot(v.x, v.z);
    if (!flat || p.y > groundY + 0.8 || speed < TYRE_POP.minSpeed) return false;
    if (near) {
      // Where the tyre is along the rover's path and to the side of it. A rover standing on the
      // tyre, or one that would only brush past, is left to the real contact.
      const ahead = (dx * v.x + dz * v.z) / speed;
      const aside = Math.abs(dx * v.z - dz * v.x) / speed;
      const gap = ahead - TYRE.radius - ROVER_REACH;
      if (ahead < TYRE.radius || aside > TYRE.radius + 0.75 || gap > speed * TYRE_POP.lead || rover.position.y > groundY + 1.3) return false;
    }
    // Up and off to one side of the rover's path, so it does not come down on a rover that
    // braked: the side it already lies to, or towards the middle of the yard if struck square.
    tyreCool = TYRE_POP.air + 0.5;
    const body = tyre.handle.body;
    const dirX = v.x / speed;
    const dirZ = v.z / speed;
    let sideX = -dirZ;
    let sideZ = dirX;
    const lies = dx * sideX + dz * sideZ;
    if ((Math.abs(lies) > 0.15 ? lies : (CENTER_X - p.x) * sideX + (CENTER_Z - p.z) * sideZ) < 0) {
      sideX = -sideX;
      sideZ = -sideZ;
    }
    _vel.x = sideX * TYRE_POP.drift;
    _vel.y = TYRE_POP.up;
    _vel.z = sideZ * TYRE_POP.drift;
    body.setLinvel(_vel, true);
    // Half a turn at a steady rate (the body's own damping would front-load it), tipping away
    // from the rover and from its path: the rims it drives under are the ones that lift.
    const rate = (Math.PI / TYRE_POP.air) * Math.SQRT1_2;
    _spin.x = (dirZ + sideZ) * rate;
    _spin.y = 0;
    _spin.z = -(dirX + sideX) * rate;
    body.setAngularDamping(0);
    body.setAngvel(_spin, true);
    _vel.y = 0;
    _spin.x = _spin.z = 0;
    return true;
  };

  const _thump = { kind: 'soft', other: 'rover', force: 0, position: new THREE.Vector3() } satisfies GameEvents['physics:impact'];

  const onImpact = ({ collider, otherCollider }: GameEvents['physics:impact']): void => {
    const rover = ctx.rover as RoverSystem | undefined;
    // A hit staged by hand elsewhere names no colliders, and is not ours.
    if (!rover || !collider || !otherCollider) return;
    // Either of the two may be the watched one: ours is whichever the rover is not.
    const roverBody = rover.body.handle;
    const struck = collider.parent()?.handle === roverBody ? otherCollider : otherCollider.parent()?.handle === roverBody ? collider : null;
    if (!struck) return;
    if (struck.handle === tyreCollider.handle) {
      ramTyre(rover, false);
      return;
    }
    for (const bag of bags) {
      if (bag.collider.handle === struck.handle) hitBag(bag, rover);
    }
  };

  const offs = [
    ctx.events.on('physics:impact', onImpact),
    ctx.events.on('activity:start', ({ id }) => {
      if (id === SLED_ID || id === SHUTTLE_ID) hold(false);
    }),
    ctx.events.on('activity:finish', ({ id }) => {
      if (id !== SLED_ID && id !== SHUTTLE_ID) return;
      endRun(true);
      refreshRecords();
      (id === SLED_ID ? sledRetry : shuttleRetry).offer();
    }),
    ctx.events.on('activity:cancel', ({ id, restart }) => {
      if (id !== SLED_ID && id !== SHUTTLE_ID) return;
      endRun(false);
      // Replaced by a fresh start: that one is already on its way. Called off because the rover
      // left for another world: nobody is here to go again.
      if (!restart && ctx.worlds.current.id === ZONE.world) (id === SLED_ID ? sledRetry : shuttleRetry).offer();
    }),
    ctx.events.on('activity:records', refreshRecords),
    // The reset key puts the rover back at the gate, and so does a recall: that run is over.
    ctx.events.on('rover:respawn', ({ cause }) => {
      if (mode !== 'free') ctx.activities.cancel(cause === 'reset' ? 'Rover reset' : cause === 'range' ? 'Rover recalled from the rim' : 'Rover recalled');
    }),
    // Gone to another world: the yard is not updated until the rover is back, so nothing may be
    // left half done. (The activity service has cancelled a run of ours by now, and that cancel
    // offers "again" where the rover was: there is nobody left to take it.)
    ctx.events.on('world:change', () => {
      endRun(false);
      hold(false);
      sledRetry.withdraw();
      shuttleRetry.withdraw();
    }),
  ];

  /* -------------------------------------------------------------- beacons */

  const pad = (f: number, r: number): THREE.Vector3 => new THREE.Vector3(worldX(f, r), groundY, worldZ(f, r));
  props.beacon(
    { id: 'gym-sled', position: pad(LANE.mark, LANE.r), radius: 3, prompt: 'Start the sled push', card: sledCard, onActivate: startSled },
    { color, radius: 1.8 },
  );
  props.beacon(
    { id: 'gym-shuttle', position: pad(COURT.start - 1.4, COURT.r), radius: 3, prompt: 'Start the shuttle run', card: shuttleCard, onActivate: startShuttle },
    { color, radius: 1.8 },
  );
  props.beacon(
    {
      id: 'gym-note',
      position: pad(notePad.f, notePad.r),
      radius: 2.8,
      prompt: 'Read the full story',
      card: noteCard,
      onActivate: () => ctx.events.emit('ui:page'),
    },
    { color: PALETTE.accent2, radius: 1.5 },
  );
  props.beacon(
    {
      id: 'gym-tidy',
      position: pad(RACK.f, RACK.r - 6.4),
      radius: 2.8,
      prompt: 'Rack the weights',
      card: {
        kicker,
        title: 'Rack the weights',
        body: 'Good gym manners: this pad puts every dumbbell, plate, kettlebell, cone and the tyre back where it started.',
        tags: ['Dumbbells', 'Barbell', 'Kettlebells', 'Tyre', 'Plates', 'Cones'],
        accent: color,
      },
      onActivate: () => {
        loose.reset();
        if (mode !== 'sled') homeSled();
        play('respawn');
        notice('Weights racked');
      },
    },
    { color, radius: 1.5 },
  );

  props.group.userData.debug = {
    reps,
    sled,
    tyre: tyre.handle,
    bags: bags.map((bag) => bag.handle),
    loose,
    get mode(): Mode {
      return mode;
    },
    /** The yard lamps: where each stands, and its break handle. */
    lamps: lampSpots.map(([f, r], i) => ({ x: worldX(f, r), z: worldZ(f, r), handle: lampBreaks[i] })),
  };

  /* ---------------------------------------------------------------- loop */

  return {
    fixedUpdate(dt) {
      const rover = ctx.rover as RoverSystem | undefined;
      slideSled(dt, mode === 'sled' && ctx.activities.current?.phase === 'running');
      if (mode !== 'free') {
        const run = ctx.activities.current;
        if (!run || run.def.id !== (mode === 'sled' ? SLED_ID : SHUTTLE_ID)) {
          // Ended without telling us (should not happen: the events above cover it).
          endRun(false);
        } else if (run.phase === 'running') {
          hold(false);
          if (mode === 'sled') stepSled(dt);
          else if (rover) stepShuttle(dt, rover);
        }
      }

      // The tyre leaves just before a ramming rover reaches it; the thump is announced by hand.
      if (rover && ramTyre(rover, true)) {
        _thump.force = Math.hypot(rover.velocity.x, rover.velocity.z) * TYRE_THUMP;
        _thump.position.copy(tyre.handle.object.position);
        ctx.events.emit('physics:impact', _thump);
      }

      // The sled goes back to its mark after a run, or once it has been left alone off it.
      if (mode !== 'sled') {
        if (sledHomeIn > 0) {
          sledHomeIn -= dt;
          if (sledHomeIn <= 0 && !homeSled()) sledHomeIn = 0.5;
        } else if (rover && sled.body.isSleeping() && !sledAtHome()) {
          const t = sled.body.translation();
          const far = (rover.position.x - t.x) ** 2 + (rover.position.z - t.z) ** 2 > 12 * 12;
          sledStray = far ? sledStray + dt : 0;
          if (sledStray > 8) sledHomeIn = 0.01;
        }
      }
    },

    update(dt, elapsed) {
      const rover = ctx.rover as RoverSystem | undefined;
      props.update(dt, elapsed);
      loose.update(dt, rover?.position);
      if (rover) {
        sledRetry.update(dt, rover);
        shuttleRetry.update(dt, rover);
      }

      // Lights: the line to touch next breathes; after a run they all stay lit for a moment.
      if (mode === 'shuttle') {
        const out = shuttle.leg % 2 === 0;
        const target = out ? COURT.lines[shuttle.leg >> 1] : 0;
        signals.set(`line${target}`, color, still ? LIT : 1.7 + 0.7 * Math.sin(elapsed * 5));
      } else if (lightsIn > 0) {
        lightsIn -= dt;
        if (lightsIn <= 0) idleLights();
      }

      // Punch bags: a rest between counted hits, and to sleep once they hang still.
      for (const bag of bags) {
        if (bag.cool > 0) bag.cool -= dt;
        const body = bag.handle.body;
        if (body.isSleeping()) continue;
        const q = bag.mesh.quaternion;
        const hanging = 1 - 2 * (q.x * q.x + q.z * q.z) > 0.9995;
        bag.calm = hanging ? bag.calm + dt : 0;
        if (bag.calm > 2.5) {
          const w = body.angvel();
          if (w.x * w.x + w.y * w.y + w.z * w.z < 0.01) body.sleep();
          bag.calm = 0;
        }
      }

      // Tyre flips: a rep is the tyre lying flat again on its other sidewall, however it got there.
      // Flat and neither rising nor falling for a quarter of a second is "lying": at the top of a
      // throw it passes through that state for a sixth of a second at most.
      if (tyreCool > 0) {
        tyreCool -= dt;
        if (tyreCool <= 0) tyre.handle.body.setAngularDamping(TYRE_DAMPING);
      }
      const tq = tyre.handle.object.quaternion;
      const tp = tyre.handle.object.position;
      const tilt = 1 - 2 * (tq.x * tq.x + tq.z * tq.z);
      const side = tilt > 0.9 ? 1 : tilt < -0.9 ? -1 : 0;
      tyreStill = side !== 0 && Math.abs(tp.y - tyreY) <= 0.6 * dt ? tyreStill + dt : 0;
      tyreY = tp.y;
      if (tyreStill >= 0.25 && side !== tyreSide) {
        tyreSide = side;
        // Carried back to its spot it is the right way up again: that is no rep.
        const carried = side === 1 && (tp.x - tyreHomeX) ** 2 + (tp.z - tyreHomeZ) ** 2 < 1e-4;
        if (!carried) {
          reps.flips++;
          boardDirty = true;
          play('score');
          if (reps.flips === 1) notice('Tyre flipped. Reps go on the chalkboard');
        }
      }

      // The top box.
      if (rover) {
        const p = rover.position;
        const f = alongOf(p.x, p.z);
        const up = p.y > groundY + topBoxY + 0.5 && Math.abs(acrossOf(p.x, p.z) - BOXES.r) < BOXES.half && Math.abs(f - topBoxF) < BOXES.length / 2;
        if (up && rover.grounded && !onTopBox) {
          onTopBox = true;
          reps.boxes++;
          boardDirty = true;
          prizeGlow = 1;
          play('collect');
          notice(`Top box, ${topBoxY.toFixed(1)} m up. Leg day done`);
        } else if (!up) {
          onTopBox = false;
        }
      }
      prizeGlow = Math.max(0, prizeGlow - dt / 4);
      prizeMaterial.color.copy(prizeTint).lerp(prizeWon, Math.min(1, prizeGlow * 2)).multiplyScalar(1.5 + prizeGlow + (still ? 0 : 0.25 * Math.sin(elapsed * 2.2)));
      if (!still) {
        prize.rotation.y = elapsed * 0.9;
        prize.position.y = topBoxY + 2.5 + Math.sin(elapsed * 1.6) * 0.14;
      }

      // The chalkboard is redrawn at most four times a second.
      boardWait -= dt;
      if (boardDirty && boardWait <= 0) {
        boardDirty = false;
        boardWait = 0.25;
        showBoard();
      }
    },

    dispose() {
      if (mode !== 'free') ctx.activities.cancel('The gym closed');
      hold(false);
      sledRetry.withdraw();
      shuttleRetry.withdraw();
      for (const off of offs) off();
      for (const bag of bags) {
        ctx.physics.remove(bag.handle);
        world.removeRigidBody(bag.anchor);
        bag.mesh.removeFromParent();
      }
      ctx.physics.remove(sled);
      sledMesh.removeFromParent();
      loose.dispose();
      // While their colliders still exist: a lamp lying broken is stood up before it is forgotten.
      for (const handle of lampBreaks) handle.remove();
      for (const collider of lampColliders) ctx.physics.removeStatic(collider);
      for (const collider of statics) ctx.physics.removeStatic(collider);
      for (const geometry of geometries) geometry.dispose();
      prizeGeometry.dispose();
      prizeMaterial.dispose();
      prize.removeFromParent();
      banner.dispose();
      banner.object.removeFromParent();
      groundText.dispose();
      scenery.dispose();
      chalk.dispose();
      frame.removeFromParent();
      delete props.group.userData.debug;
      props.dispose();
    },
  };
}
