/**
 * THE LAUNCH COMPLEX: where the visitor builds the Moon lander, which takes the rover up to
 * the ship that flies to every other world.
 *
 * Looking north from the spawn: the pad straight ahead with the striped service tower on its
 * left and the yellow crane on its right, a status board hung on the crane's mast; in the yard
 * round the crane the three sections of the lander stand on their cradles. Chevrons on the
 * ground run from the spawn to a glowing plate beside the first of them.
 *
 * THE BUILD needs no key. While the rover stands on the plate of the section that is next, the
 * crane works: its lifting frame comes down on the section, clamps on, lifts it, swings it
 * over the pad and lowers it onto the stack. Drive off and the load is held where it is; come
 * back and the work goes on. Sections go up in order (the crew cabin, the tank, the top); the
 * plates of the later ones show a lock. When a section is seated this place hides its own copy
 * and tells the flight (`ctx.flight.stack()`), which shows that section on the lander in the
 * same frame.
 *
 * THE VIEW of the pad while a section is set down is the visitor's. The chase view turns
 * round the stack instead of the rover (`CameraApi.setSubject`): a drag, the zoom and a pad's
 * right stick work throughout, nothing holds the rover, and the view goes back behind it the
 * moment it leaves the plate. No scripted shot is taken anywhere in this place.
 *
 * The lander itself, its ramp and its trips belong to the flight system. This place follows
 * it: the yard always shows the sections that do not stand on the pad yet, the tower's arm is
 * across while a finished lander stands here, and the board says when the lander is up with
 * the ship. The launch plate on the ramp lane (a rover that flies itself) is the flight's too:
 * this place only keeps off it.
 *
 * Everything that never moves is merged into four meshes (launch/yard.ts); every light that
 * changes is a run of vertices in one of them (launch/signals.ts, launch/signs.ts). Lamp posts,
 * cones, rails and signs are kit props and break; the tower, the crane, the cradles and the
 * sections stay solid.
 *
 * DEBUG: `window.__zemanister.systems['zone:launch'].debug`: `ops` (the crane's timeline),
 * `berths`, `furniture`, `mode`, `next`, `onPlate`, `arm`, `board` (what the status board
 * says), `standing`, `watching` (the section whose stacking has the view, -1: none) and `view`
 * (`on`: the rig turns round this place's point now; `section`; `distance` and `heading` of
 * its rest; `seated`: seconds since that section was seated, -1 before).
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { LANDER, PALETTE, ROCKET } from '../../config';
import { HaloMaterial, holo } from '../materials';
import { createPropSet, paintMaterial } from '../props';
import { TOWER, makeLaunchTower, makeSection, type RocketSection } from '../rocket';
import { makeGroundText } from '../text';
import type { AudioSystem, CardData, FlightSystem, GameContext, Interactable, RoverSystem, System, WorldId } from '../../types';
import { makeStatusBoard, type BoardMode } from './launch/board';
import { makeCrane } from './launch/crane';
import { placeFurniture } from './launch/furniture';
import { BERTHS, BOARD_Z, CRADLE_TOP, CRANE, FEET_REACH, INFO, PAD, PLATE_RADIUS, ZONE, type Berth } from './launch/layout';
import { CraneOps } from './launch/ops';
import { Signals } from './launch/signals';
import { makeSigns, type PlateState, type YardMode } from './launch/signs';
import { sculptYard } from './launch/yard';

const TOTAL = ROCKET.stages.length;
/** Radius of a section's hull as a collider (the hull's 3.1 m and its joint rings). */
const HULL = ROCKET.radius + 0.1;
/**
 * The cabin's four legs stand out from its hull on the cradle as they do on the pad (their
 * struts are fixed; only the rods slide). A post is solid round each: `ring` from the
 * section's axis, from `from` to `to` above the section's base. It takes in the foot pad,
 * which hangs 0.6 m over the ground with its rod in (too low for the rover to nose in
 * under), and the strut down to it; further in the strut is 2.6 m up and more, over the
 * rover's head. Reckoned from the lander's model (world/rocket), not driven.
 */
const LEG_POST = { ring: LANDER.feet - 0.4, radius: 0.85, from: 0.3, to: 2.4 } as const;
/**
 * The top section's dome as two drums, heights above the section's base: the hull's own
 * radius up to `shoulder` (the dome's foot and first shoulder), then `radius` up to `deck`
 * (the second shoulder, to the flat top deck). They are the lander's own two drums for its
 * top (world/rocket/colliders.ts). Reckoned, not driven.
 */
const TOP_DOME = { shoulder: 1.3, deck: 2.9, radius: 2.3 } as const;
/** The rover counts as on a plate within this distance of its centre, and stays on it out to the second. */
const ON_PLATE = PLATE_RADIUS - 0.3;
const OFF_PLATE = PLATE_RADIUS + 0.35;
/**
 * The tower's arm takes this long to swing across. It leaves with the count (3 s on a first
 * trip: it is away before lift-off) and, where the count is shorter (2.1 s on a repeat, less
 * when hurried at the helm), finishes in the first moments of the climb: the yard is still in
 * the picture then, and an arm that jumped would be seen from the cabin's windows.
 */
const ARM_SECONDS = 2.6;
/** Further than this from the pad the rover cannot be on a plate, and the lights on the ground cannot be seen. */
const NEAR = 170;
/**
 * The pay-off of the build is on the pad, and a rover that followed the arrows onto a plate
 * has its back to it. So while the crane brings a section in over the stack and sets it down,
 * and for a moment after it is seated, the chase view turns round the stack instead of the
 * rover (`CameraApi.setSubject`): round the point being worked, resting on the bearing and at
 * the distance of a look at the pad from behind the rover. It is the same after the last
 * section: the rest is not taken round to the ramp to watch the lander open, because a rest
 * that swings from the last plate's bearing to the door's passes through the crane's mast.
 * The view is the visitor's all the while: a drag, the zoom and a pad's right stick turn it,
 * and it comes back to its rest by itself; the rover keeps its controls, and the view goes
 * back behind it the moment it leaves the plate. Under reduced motion the chase view is left
 * alone.
 *
 * `back`, `up`, `aside`: where the view rests from, reckoned from the rover: back along the
 * line from the pad through it, up, and to the side of that line the crane's mast is not on
 * (the mast and the board it carries would otherwise stand in front of the stack from plate
 * 2). The subject's distance is the length from there to the point looked at (31 to 36 m, by
 * the plate), its heading the bearing of that line; how high the lens rests is the rig's own
 * resting pitch. `near`: how close to the pad's axis the load is when the view begins. `aim`:
 * how far above the load's base it looks. `in`, `out`, `away`: seconds the view takes to come,
 * to go once a section is seated, and to go when the rover leaves the plate. `stay`: seconds
 * it stays after a section is seated. Reckoned, not driven.
 */
const VIEW = { back: 9, up: 3.2, aside: 4, near: 8, aim: 3, in: 1.1, out: 1.2, away: 0.7, stay: 1.5 } as const;

/** Where a section of this place's own is. */
type Standing =
  /** On its cradle, solid. */
  | 'cradle'
  /** In the crane's frame. */
  | 'carried'
  /** On the pad as part of the lander: this place's copy is hidden. */
  | 'stacked'
  /** Wanted back on its cradle, but the rover is in the way: hidden until it is clear. */
  | 'pending';

interface Section {
  berth: Berth;
  model: RocketSection;
  standing: Standing;
  /** Solid while it stands on its cradle. */
  fixed: RAPIER.Collider[];
  /** Solid while it hangs from the crane: a body moved by hand. */
  carried: RAPIER.RigidBody;
  legs: number;
}

const STAGE_SHORT = ['crew cabin', 'tank section', 'top deck'] as const;

export function createLaunchZone(ctx: GameContext): System {
  const detail = ctx.quality.settings.detail;
  const gentle = ctx.reducedMotion;
  const R = ctx.rapier;
  const world = ctx.physics.world;
  const props = createPropSet(ctx, 'zone-launch');
  const group = props.group;

  const notice = (text: string): void => ctx.events.emit('ui:notice', { text });
  // The audio is installed after the places, and either may have failed to start: read them when they are used.
  const audio = (): AudioSystem | undefined => ctx.audio as AudioSystem | undefined;
  const flight = (): FlightSystem | undefined => ctx.flight as FlightSystem | undefined;

  /* ---------------------------------------------------------- still parts */

  const signals = new Signals();
  const signs = makeSigns(signals, gentle);
  const beacon = signals.light();
  signals.box(beacon, 0.36, 0.36, 0.36, CRANE.x, CRANE.apex + 0.2, CRANE.z);
  const yard = sculptYard(detail, signals, signs);

  const paint = paintMaterial();
  const owned: { dispose(): void }[] = [];
  const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material, name: string, cast: boolean, receive: boolean): THREE.Mesh => {
    const made = new THREE.Mesh(geometry, material);
    made.name = name;
    made.castShadow = cast;
    made.receiveShadow = receive;
    group.add(made);
    owned.push(geometry);
    return made;
  };
  // The mast is the tallest thing for a long way: it must not drop out with distance.
  mesh(yard.solid.build(), paint, 'launch-static', true, true).userData.selfCulled = true;
  mesh(yard.ground.build(), paint, 'launch-paint', false, true);
  const lampMesh = signals.build('launch-lamps');
  lampMesh.userData.selfCulled = true;
  group.add(lampMesh);
  owned.push(signals);
  if (yard.beams.triangles > 0) {
    const beamMaterial = holo(PALETTE.accent3, 0.085).clone();
    beamMaterial.vertexColors = true;
    owned.push(beamMaterial);
    mesh(yard.beams.build(), beamMaterial, 'launch-beams', false, false);
  }

  const statics: RAPIER.Collider[] = [];
  for (const solid of yard.solids) {
    if (solid.shape === 'box') statics.push(ctx.physics.addStaticBox({ x: solid.x, y: solid.y, z: solid.z }, { x: solid.hx, y: solid.hy, z: solid.hz }, solid.yaw ?? 0));
    else statics.push(ctx.physics.addStatic(R.ColliderDesc.cylinder(solid.halfHeight, solid.radius), { position: { x: solid.x, y: solid.y, z: solid.z }, friction: 0.7 }));
  }

  // Names on the ground: read by someone driving up to each plate, and in the box at the foot of the ramp.
  const groundText = makeGroundText(PALETTE.trim, { name: 'launch-ground-text', lift: 0.03 });
  for (const b of BERTHS) {
    const dx = b.plate.x - b.x;
    const dz = b.plate.z - b.z;
    const d = Math.hypot(dx, dz);
    const out = PLATE_RADIUS + 1.25;
    groundText.add(b.label, { x: b.plate.x + (dx / d) * out, z: b.plate.z + (dz / d) * out, heading: Math.atan2(dx, dz), length: 0.85 });
  }
  groundText.add('BOARDING', { x: PAD.x, z: BOARD_Z, heading: 0, length: 0.8 });
  groundText.build(group);
  owned.push(groundText);

  // The status board's screen, on the frame the mast carries.
  const board = makeStatusBoard(CRANE.board.width, CRANE.board.height, ZONE.color);
  board.object.position.set(CRANE.x, CRANE.board.y, CRANE.z + CRANE.half + 0.75 + 0.165);
  board.object.userData.selfCulled = true;
  group.add(board.object);
  owned.push(board);

  // The halo of the beacon on top of the crane.
  const beaconTint = new THREE.Color(PALETTE.danger);
  const haloMap = new THREE.CanvasTexture(haloCanvas());
  const haloMaterial = new HaloMaterial({ map: haloMap, color: PALETTE.danger, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const halo = new THREE.Sprite(haloMaterial);
  halo.position.set(CRANE.x, CRANE.apex + 0.2, CRANE.z);
  halo.userData.selfCulled = true;
  group.add(halo);
  owned.push(haloMap, haloMaterial);

  /* ---------------------------------------------------------------- crane */

  const crane = makeCrane(detail);
  group.add(crane.object);
  const ops = new CraneOps();

  /* ---------------------------------------------------------------- tower */

  const tower = props.place(makeLaunchTower(ctx), { x: PAD.x - TOWER.standoff, z: PAD.z, heading: -Math.PI / 2 });
  let arm = 0;
  let armTarget = 0;

  const furniture = placeFurniture(props, detail);

  /* ------------------------------------------------------------- sections */

  const sections: Section[] = BERTHS.map((berth) => {
    const model = makeSection(berth.id, ctx);
    group.add(model.object);
    const fixed: RAPIER.Collider[] = [];
    const column = (y0: number, y1: number, radius: number, x = berth.x, z = berth.z): void => {
      fixed.push(ctx.physics.addStatic(R.ColliderDesc.cylinder((y1 - y0) / 2, radius), { position: { x, y: berth.rest + (y0 + y1) / 2, z }, friction: 0.6 }));
    };
    // From the top of the cradle up. The cabin and the tank are one drum each (the cabin's
    // hull begins where its cradle ends). The top is two, to its dome's shape (TOP_DOME): a
    // rover that flies itself can come down on it, and must stand on the deck that is drawn.
    if (berth.id === 'nose') {
      column(0, TOP_DOME.shoulder, HULL);
      column(TOP_DOME.shoulder, TOP_DOME.deck, TOP_DOME.radius);
    } else column(CRADLE_TOP - berth.rest, berth.height, HULL);
    if (berth.id === 'bay') {
      // Its four legs, on the section's diagonals.
      for (let q = 0; q < 4; q++) {
        const a = Math.PI / 4 + q * (Math.PI / 2) + berth.yaw;
        column(LEG_POST.from, LEG_POST.to, LEG_POST.radius, berth.x + Math.sin(a) * LEG_POST.ring, berth.z + Math.cos(a) * LEG_POST.ring);
      }
    }
    const carried = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(berth.x, berth.rest + berth.height / 2, berth.z));
    // The same shapes on the hook, placed about the body, which is half the section's height above its base.
    if (berth.id === 'nose') {
      world.createCollider(R.ColliderDesc.cylinder(TOP_DOME.shoulder / 2, HULL).setTranslation(0, TOP_DOME.shoulder / 2 - berth.height / 2, 0).setFriction(0.6), carried);
      world.createCollider(
        R.ColliderDesc.cylinder((TOP_DOME.deck - TOP_DOME.shoulder) / 2, TOP_DOME.radius)
          .setTranslation(0, (TOP_DOME.deck + TOP_DOME.shoulder) / 2 - berth.height / 2, 0)
          .setFriction(0.6),
        carried,
      );
    } else world.createCollider(R.ColliderDesc.cylinder(berth.height / 2, HULL).setFriction(0.6), carried);
    carried.setEnabled(false);
    return { berth, model, standing: 'cradle', fixed, carried, legs: -1 };
  });

  const setLegs = (section: Section, t: number): void => {
    if (section.legs === t) return;
    section.legs = t;
    section.model.setLegs(t);
  };

  /** Put a section into one of its states: where it shows and what of it is solid. */
  const stand = (section: Section, standing: Standing): void => {
    const { berth, model } = section;
    section.standing = standing;
    const onCradle = standing === 'cradle';
    for (const collider of section.fixed) collider.setEnabled(onCradle);
    section.carried.setEnabled(standing === 'carried');
    model.object.visible = onCradle || standing === 'carried';
    if (onCradle) {
      model.object.position.set(berth.x, berth.rest, berth.z);
      model.object.rotation.y = berth.yaw;
      setLegs(section, 0);
    }
  };

  for (const section of sections) stand(section, 'cradle');

  /* ---------------------------------------------------------------- state */

  /** Sections standing on the pad when there is no flight system to ask. */
  let ownCount = 0;
  let count = -1;
  let at: WorldId = 'moon';
  let mode: YardMode = 'build';
  let next = 0;
  /** A countdown has begun on this pad: the arm is away and the board says so. */
  let launching = false;
  /** The lander is coming down on this pad: until it stands, the board says that (and not that it is up with the ship). */
  let landing = false;
  let onPlate = false;
  let lifting = false;
  let hinted = false;
  /** Seconds the rover has stood on a plate whose turn has not come, and whether it has been told. */
  let lockedFor = 0;
  let lockedTold = -1;
  let first = true;

  const info: Interactable = {
    id: 'launch-info',
    position: new THREE.Vector3(INFO.x, 0, INFO.z),
    radius: INFO.radius,
    prompt: 'Show the next step',
    onFocus: () => signs.setInfo(true),
    onBlur: () => signs.setInfo(false),
    onActivate: () => {
      signs.nudge();
      if (mode === 'away') notice('The lander is up with the ship. It lands on this pad when you fly back.');
      else if (mode === 'ready') notice('The lander is ready. Drive up the ramp to board.');
      else notice(`Park on plate ${next + 1}, beside the ${STAGE_SHORT[next]}.`);
    },
  };
  ctx.interactions.add(info);

  const card = (): CardData => {
    const facts =
      mode === 'away'
        ? [{ label: 'Lander', value: 'Up with the ship' }]
        : [
            { label: 'Stacked', value: `${Math.min(count, TOTAL)} of ${TOTAL}` },
            { label: 'Next', value: mode === 'ready' ? 'Drive up the ramp' : `Plate ${next + 1}: ${ROCKET.stages[next].name.toLowerCase()}` },
          ];
    return {
      kicker: ZONE.name,
      title: mode === 'away' ? 'The pad is empty' : mode === 'ready' ? 'Ready to fly' : 'Build the lander',
      body:
        mode === 'away'
          ? 'The lander is up with the ship. It comes back down to this pad when you fly home.'
          : mode === 'ready'
            ? 'All three sections stand. Drive up the ramp into the cabin and choose where to at the helm pad. The lander takes the rover up to the Mars ship.'
            : 'Three sections wait in the yard. Park on the glowing plate beside each one and the crane stacks it on the pad. When all three stand, drive up the ramp and choose where to fly.',
      facts,
      accent: ZONE.color,
    };
  };

  const boardMode = (): BoardMode => (landing ? 'landing' : mode === 'away' ? 'away' : launching ? 'launch' : mode);

  /** Read the lander's state and make the yard agree with it. */
  const refresh = (): void => {
    const rocket = flight();
    const nowCount = rocket ? rocket.stages : ownCount;
    const nowAt = rocket ? rocket.at : 'moon';
    const changed = nowCount !== count || nowAt !== at;
    count = nowCount;
    at = nowAt;
    mode = at !== 'moon' ? 'away' : count >= TOTAL ? 'ready' : 'build';
    next = mode === 'build' ? count : TOTAL;

    // The crane drops what the lander no longer wants from it.
    if (ops.job >= 0 && ops.job !== next) ops.send(next);
    for (const section of sections) {
      const inYard = section.berth.index >= count;
      if (!inYard) {
        if (section.standing !== 'stacked') stand(section, 'stacked');
      } else if (section.standing === 'stacked' || (section.standing === 'carried' && ops.load !== section.berth.index)) {
        // Back to its cradle: once the rover is out of the way (see `update`).
        stand(section, 'pending');
      }
    }

    armTarget = mode === 'ready' && !launching ? 1 : 0;
    if (first) {
      // As found: nothing swings or travels into place while the page loads.
      first = false;
      arm = armTarget;
      tower.setArm(arm);
      ops.place(next);
      crane.setPose(ops.pose);
      for (const section of sections) if (section.standing === 'pending') stand(section, 'cradle');
    }
    signs.setYard(mode, next);
    board.show({ mode: boardMode(), stages: Math.min(count, TOTAL), lifting });
    info.card = card();
    if (changed) lockedTold = -1;
  };

  /** The rover is clear of a cradle: a section may appear on it. */
  const clearOf = (berth: Berth, rover: RoverSystem): boolean => {
    if (rover.stowed) return true;
    const p = rover.position;
    return Math.hypot(p.x - berth.x, p.z - berth.z) > berth.keep + 1.8;
  };

  /* ------------------------------------------------------------- pad view */

  /** Where the view rests from, and the point it turns round. */
  const viewAt = new THREE.Vector3();
  const viewAim = new THREE.Vector3();
  /**
   * What the chase view turns round while a section is set down (`CameraApi.setSubject`). The
   * rig keeps this object and reads it every frame: its point is `viewAim`, written as the
   * load comes down; `heading` and `distance` are the bearing and the length of the line from
   * that point to `viewAt` (`frameView`). No body is named: the point is inside the section on
   * the hook and then inside the stack, and the rig takes whatever is that near the point for
   * the subject itself.
   */
  const subject = { position: viewAim, heading: 0, distance: 1, drop: 0 };
  /** Where the view rests behind the rover. */
  const behind = new THREE.Vector3();
  /** The section whose stacking has the view (-1: the view is the rover's own), and seconds since it was seated (-1: not yet). */
  let watching = -1;
  let seatedFor = -1;

  /** Rest the subject's view where `viewAt` stands: on that bearing from the point it turns round, that far off. */
  const frameView = (): void => {
    subject.heading = Math.atan2(viewAt.x - viewAim.x, viewAt.z - viewAim.z);
    subject.distance = viewAt.distanceTo(viewAim);
  };

  const beginView = (index: number, rover: RoverSystem): void => {
    const rig = ctx.cameraRig;
    // Somebody else's view (a director's shot, a ship's helm) is theirs to keep.
    if (!rig || rig.scripted || rig.subject !== null || ctx.state.cinematic) return;
    const p = rover.position;
    const dx = p.x - PAD.x;
    const dz = p.z - PAD.z;
    const d = Math.hypot(dx, dz) || 1;
    // Square to that line, on the side away from the mast.
    const side = (-dz * (CRANE.x - PAD.x) + dx * (CRANE.z - PAD.z) > 0 ? -VIEW.aside : VIEW.aside) / d;
    behind.set(p.x + (dx * VIEW.back) / d - dz * side, 0, p.z + (dz * VIEW.back) / d + dx * side);
    behind.y = Math.max(p.y + VIEW.up, ctx.terrain.heightAt(behind.x, behind.z) + 2);
    viewAt.copy(behind);
    viewAim.set(PAD.x, ops.base + VIEW.aim, PAD.z);
    frameView();
    watching = index;
    seatedFor = -1;
    rig.setSubject(subject, { blend: VIEW.in });
  };

  /** Hand the view back to the chase view behind the rover over `blend` seconds. */
  const endView = (blend: number): void => {
    if (watching < 0) return;
    watching = -1;
    const rig = ctx.cameraRig;
    // Only its own: whoever has the view by now keeps it.
    if (rig && rig.subject === subject) rig.setSubject(null, { blend });
  };

  const stepView = (dt: number, rover: RoverSystem): void => {
    const rig = ctx.cameraRig;
    // The rig turns round something else now (a ship's helm): that view is theirs to keep.
    if (!rig || rig.subject !== subject) {
      watching = -1;
      return;
    }
    // A cinematic has the picture, or a quick trip the rover: let go at once.
    if (ctx.state.cinematic || rover.stowed) {
      endView(0);
      return;
    }
    const plate = BERTHS[watching].plate;
    if (Math.hypot(rover.position.x - plate.x, rover.position.z - plate.z) > OFF_PLATE) {
      endView(VIEW.away);
      return;
    }
    if (seatedFor < 0) {
      // The crane has let the job go (the count was changed from outside): nothing left to watch.
      if (ops.load !== watching) {
        endView(VIEW.out);
        return;
      }
      // Down with the load.
      viewAim.y += (ops.base + VIEW.aim - viewAim.y) * (1 - Math.exp(-6 * dt));
      frameView();
      return;
    }
    seatedFor += dt;
    if (seatedFor >= VIEW.stay) endView(VIEW.out);
  };

  const seat = (index: number): void => {
    const section = sections[index];
    const rocket = flight();
    ownCount = index + 1;
    lifting = false;
    if (watching === index) seatedFor = 0;
    setLegs(section, 1);
    signs.flash();
    const sound = audio();
    if (sound) {
      sound.play('latch', { at: { x: PAD.x, y: section.berth.seat + 1, z: PAD.z } });
      // A short rising figure; the last section gets the whole phrase.
      const figure = index === TOTAL - 1 ? [13, 15, 17, 20] : [13 + index, 16 + index];
      figure.forEach((degree, i) => sound.tone(degree, { voice: 'chime', volume: 0.5, delay: 0.12 + i * 0.14 }));
    }
    ctx.cameraRig?.shake(0.16);
    const left = TOTAL - index - 1;
    notice(`${ROCKET.stages[index].name} stacked. ${left === 0 ? 'The lander is complete.' : left === 1 ? 'One to go.' : 'Two to go.'}`);
    if (rocket) {
      // The lander takes the section over in this same frame; this place's copy goes.
      stand(section, 'stacked');
      if (rocket.stages === index) rocket.stack();
    } else {
      // No flight system: the copy itself stays standing on the pad.
      section.standing = 'stacked';
      section.carried.setEnabled(false);
      section.model.object.position.set(PAD.x, section.berth.seat, PAD.z);
      section.model.object.rotation.y = 0;
    }
    refresh();
  };

  const offs = [
    ctx.events.on('rocket:stage', refresh),
    ctx.events.on('rocket:pad', () => {
      launching = false;
      landing = false;
      refresh();
    }),
    ctx.events.on('flight:phase', ({ phase, from, to }) => {
      if (from !== 'moon') {
        // Coming home: from the landing burn on, the pad is not "clear until it flies back".
        if (to === 'moon' && phase === 'descent') {
          landing = true;
          refresh();
        }
        return;
      }
      // The arm leaves with the count and, if the count was short, goes on swinging through
      // the first moments of the climb (see ARM_SECONDS): it is never put away at a stroke.
      if (phase === 'countdown' || phase === 'ascent') launching = true;
      else if (phase === 'touchdown') launching = false;
      refresh();
    }),
    ctx.events.on('world:change', ({ to }) => {
      refresh();
      if (to !== 'moon') return;
      // Back on the Moon: as it should be found, not caught half-way through a move.
      arm = armTarget;
      tower.setArm(arm);
    }),
    // Someone else's picture from here on (a cinematic has its own shot; a quick trip goes to
    // the chase view): this place's view lets go at once, and nothing of it comes back after.
    ctx.events.on('cine:begin', () => endView(0)),
    ctx.events.on('rover:teleport', () => endView(0)),
    ctx.events.on('zone:enter', ({ id }) => {
      if (id !== 'launch' || hinted || mode !== 'build' || ctx.state.cinematic) return;
      hinted = true;
      // (One line each: a longer notice runs under the name plate on a narrow screen.)
      notice(count === 0 ? 'Follow the arrows and park on plate 1.' : `Next: park on plate ${next + 1}.`);
    }),
  ];

  refresh();

  /* --------------------------------------------------------------- update */

  const next3 = { x: 0, y: 0, z: 0 };
  const viewShown = { on: false, section: -1, distance: 0, heading: 0, seated: -1 };
  const loop = { tone: 0, at: crane.hook };
  const lastHook = new THREE.Vector3().copy(crane.hook);
  let flashed = false;

  const system: System & { readonly debug: unknown } = {
    fixedUpdate() {
      // The section in the frame is solid where it hangs.
      if (ops.load < 0) return;
      const section = sections[ops.load];
      next3.x = crane.hook.x;
      next3.y = ops.base + section.berth.height / 2;
      next3.z = crane.hook.z;
      section.carried.setNextKinematicTranslation(next3);
    },

    update(dt, elapsed) {
      props.update(dt, elapsed);
      const rover = ctx.rover as RoverSystem | undefined;
      if (!rover) return;
      const rocket = flight();
      // The flight may change under this place without an event reaching it.
      if (rocket && (rocket.stages !== count || rocket.at !== at || ((launching || landing) && !rocket.busy))) {
        if (!rocket.busy) launching = landing = false;
        refresh();
      }

      const p = rover.position;
      const near = Math.hypot(p.x - PAD.x, p.z - PAD.z) < NEAR;
      const free = !rover.stowed && !ctx.state.cinematic && !(rocket?.busy ?? false);

      // A section that is wanted back on its cradle appears once the rover is out of its way.
      for (let i = 0; i < sections.length; i++) {
        const section = sections[i];
        if (section.standing === 'pending' && clearOf(section.berth, rover)) stand(section, 'cradle');
      }

      // Which plate the rover stands on.
      let on = -1;
      if (near) {
        for (let i = 0; i < BERTHS.length; i++) {
          const plate = BERTHS[i].plate;
          const reach = i === next && onPlate ? OFF_PLATE : ON_PLATE;
          if (Math.hypot(p.x - plate.x, p.z - plate.z) <= reach) on = i;
        }
      }
      onPlate = free && mode === 'build' && on === next;
      const target = next < TOTAL ? sections[next] : null;
      // Nothing is ever swung or lowered over the rover: a load that is low and near it waits.
      // (The cabin's feet reach further than its hull.)
      let safe = true;
      if (ops.load >= 0 && (ops.swinging || ops.phase === 'lower')) {
        const reach = (ops.load === 0 ? FEET_REACH : HULL) + 3;
        safe = Math.hypot(p.x - crane.hook.x, p.z - crane.hook.z) > reach || ops.base > p.y + 2.6;
      }
      if (!safe) ops.halt();
      const ready = target !== null && (target.standing === 'cradle' || target.standing === 'carried');
      const working = onPlate && ready && safe;

      const did = ops.step(dt, next, working);
      crane.setPose(ops.pose);
      if (did === 'gripped' && target) {
        stand(target, 'carried');
        target.carried.setTranslation({ x: target.berth.x, y: target.berth.rest + target.berth.height / 2, z: target.berth.z }, true);
        audio()?.play('latch', { volume: 0.45, rate: 1.5, at: crane.hook });
      }
      if (ops.load >= 0) {
        const section = sections[ops.load];
        section.model.object.position.set(crane.hook.x, ops.base, crane.hook.z);
        section.model.object.rotation.y = ops.pose.yaw;
        if (section.berth.id === 'bay') setLegs(section, Math.round(ops.legs * 40) / 40);
      }
      if (did === 'seated') seat(ops.seated);

      // The view of the pad while a section comes in over the stack and is set down.
      if (watching >= 0) stepView(dt, rover);
      else if (!gentle && working && ops.load === next && (ops.phase === 'lower' || (ops.swinging && Math.hypot(crane.hook.x - PAD.x, crane.hook.z - PAD.z) < VIEW.near))) beginView(next, rover);

      const nowLifting = ops.job >= 0 && ops.phase !== 'reach';
      if (nowLifting !== lifting) {
        lifting = nowLifting;
        board.show({ mode: boardMode(), stages: Math.min(count, TOTAL), lifting });
      }

      // The hoist is heard for as long as anything moves, from where the hook is.
      const moved = crane.hook.distanceTo(lastHook) / Math.max(dt, 1e-3);
      lastHook.copy(crane.hook);
      if (moved > 0.03) {
        loop.tone = Math.min(1, moved / 5);
        audio()?.loop('crane', Math.min(1, 0.35 + moved / 3), loop);
      }

      if (near) {
        for (let i = 0; i < BERTHS.length; i++) {
          let state: PlateState;
          if (mode === 'away') state = 'off';
          else if (i < count) state = 'done';
          else if (i > next) state = 'locked';
          else if (!onPlate) state = 'next';
          else state = working && ops.job === i ? 'active' : 'wait';
          signs.setPlate(i, state, ops.job === i ? ops.progress : 0);
        }
        // A word for someone waiting on a plate whose turn has not come.
        if (free && mode === 'build' && on > next) {
          lockedFor += dt;
          if (lockedFor > 0.7 && lockedTold !== on) {
            lockedTold = on;
            notice(`Plate ${on + 1} unlocks once plate ${next + 1} is done.`);
          }
        } else {
          lockedFor = 0;
        }
        signs.update(dt, elapsed);
      }

      // The beacon on top of the crane: out of step with the tower's and the lander's.
      const lit = gentle ? 0.45 + 0.25 * Math.sin(elapsed * 0.9 + 2.6) : (elapsed + 0.5) % 2.4 < 0.5 ? 1 : 0;
      if (gentle || lit > 0 !== flashed) {
        flashed = lit > 0;
        signals.paint(beacon, beaconTint, 0.35 + lit * 2.4);
        haloMaterial.opacity = 0.12 + lit * 0.65;
        halo.scale.setScalar(1.8 + lit * 4);
      }
      signals.flush();

      // The tower's arm.
      if (arm !== armTarget) {
        const step = dt / ARM_SECONDS;
        arm = arm < armTarget ? Math.min(armTarget, arm + step) : Math.max(armTarget, arm - step);
        tower.setArm(arm);
      }

      for (let i = 0; i < sections.length; i++) if (sections[i].model.object.visible) sections[i].model.update(dt, elapsed);
    },

    dispose() {
      for (const off of offs) off();
      endView(0);
      ctx.interactions.remove(info.id);
      for (const section of sections) {
        for (const collider of section.fixed) ctx.physics.removeStatic(collider);
        world.removeRigidBody(section.carried);
        section.model.dispose();
      }
      for (const collider of statics) ctx.physics.removeStatic(collider);
      crane.dispose();
      furniture.dispose();
      for (const item of owned) item.dispose();
      props.dispose();
    },

    /** For tests and the console: `__zemanister.systems['zone:launch'].debug`. */
    debug: {
      ops,
      berths: BERTHS,
      furniture: furniture.counts,
      get mode() {
        return mode;
      },
      get next() {
        return next;
      },
      get onPlate() {
        return onPlate;
      },
      get arm() {
        return arm;
      },
      /** What the status board says. */
      get board() {
        return boardMode();
      },
      get watching() {
        return watching;
      },
      /** The view of the pad while a section is set down (one object, reused): see the header. */
      get view() {
        viewShown.on = watching >= 0 && ctx.cameraRig?.subject === subject;
        viewShown.section = watching;
        viewShown.distance = subject.distance;
        viewShown.heading = subject.heading;
        viewShown.seated = seatedFor;
        return viewShown;
      },
      get standing() {
        return sections.map((section) => section.standing);
      },
    },
  };
  return system;
}

/** Soft round sprite texture for the beacon's halo. */
function haloCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const g = canvas.getContext('2d');
  if (g) {
    const gradient = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gradient;
    g.fillRect(0, 0, 64, 64);
  }
  return canvas;
}
