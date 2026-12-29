/**
 * The rover: a Rapier dynamic chassis on a ray-cast vehicle controller, plus the visual rig
 * and the effects it drives. Physics decisions are made in `fixedUpdate`; `update` only reads
 * the simulation and animates.
 *
 * In water (see `ctx.water`) the same chassis floats: buoyancy takes the weight off the wheels
 * as the ground falls away, and paddles and a rudder take over from the tyres. The two overlap
 * on a shore, which is what makes driving in and out seamless. It floats on the surface as it
 * stands: the still level and whatever lifts it just now (a wave, `WaterApi.lift`), and it lies
 * on that lifted surface by its true slope.
 *
 * One rover for every world. What differs from world to world is data: its gravity, its
 * `feel` (contract/feel.ts), the height it falls out of the world at and where it is put back.
 * What a world's own code adds is a push (a wind, a pull: `addPush`) or a change of grip
 * (`setGrip`). A push may ask two more things of the rover itself. With `steer` it turns the
 * front wheels of a rover that coasts on its wheels the way its path would bend if the tyres
 * did not hold against it: they cancel a side push below their grip every step, so strength
 * alone bends no path (`veer`). With `whip` the antenna hangs towards whatever pushes, while
 * the rover stands on its wheels or floats. For a push that asks neither, and for a rover
 * that is held, put away, weightless or in the air, both are nothing at all.
 *
 * And one place has no ground at all: there the rover is weightless (`setWeightless`). Its
 * gravity is off, its wheels are not solved and it is locked level; the thrusters bring it to
 * the velocity the controls ask for, in all three directions (`stepWeightless`). Every limit
 * that reckons with ground (the fall, the range, stranded, righting) is suspended meanwhile,
 * and the mode ends by itself the moment anything places the rover. Where a place has a spin
 * to be matched (`WeightlessSpec.spin`) the steering changes the yaw rate instead of setting
 * it, the rate is kept, and no push's lever turns the nose. Field hover borrows these
 * controls but retains the world's edge, carries and floor, and can land automatically.
 *
 * A ship, a lift and the rover's own flight between worlds (world/flight) ask four things
 * more. `shift` moves the rover by a vector with everything about it as it was: the edge's
 * carry by any vector, said on 'rover:shift' with `by: 'carry'` (the edge's own says 'edge').
 * `setSheltered` keeps every world's own push off it for its next step: a one-step latch, read
 * and forgotten where the pushes are sampled. A push that is weight (`RoverPush.laden`: a
 * burn) makes the engine labour for as long as it presses the rover onto its wheels. And a
 * 'world:change' that says `carried` takes on the new world's numbers without ending a float:
 * the rover was not placed there. `clearTracks` wipes what it has laid, which hangs in the
 * scene and not under the world a ship leaves in the picture.
 *
 * What the rover wears (`wear`, `outfit`: the paint, pennant, lamps and lights the passport's
 * stamps earn) is drawn inside the rig's own meshes (./outfit.ts): this file only hands it the
 * frame's motion and reads back how bright the tail lights are.
 *
 * Round a ring (contract/ring.ts) the carry is the edge's, one length back along the ring, and
 * is said with `by: 'ring'`. And the cockpit view (core/camera/seat.ts) asks two things of the
 * rig: `setGaze` turns the head where the visitor looks, and `sway` hands on how the body
 * stands on its springs as last drawn.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG, NO_GROUND, PALETTE, worldById, zoneById, type WorldDef, type ZoneDef } from '../config';
import { EDGE, edgeFall, edgeImage } from '../contract/edge';
import { RING, ringImage, ringLength } from '../contract/ring';
import type { ControlState, GameContext, RespawnCause, RoverPush, RoverSetup, RoverSystem, SurfaceKind, WeightlessSpec } from '../types';
import { liftAt, swellAt } from '../world/water';
import { createArmour } from '../expedition/pilots/armour';
import { RoverEffects } from './effects';
import { EXHAUST, SPRINGS, STANDARD } from './garage';
import { buildGhostGeometry, buildRoverRig, createGhost } from './mesh';
import {
  FOOTPRINT,
  GRAVITY,
  HULL_HALF_LENGTH,
  HULL_HALF_WIDTH,
  SUSPENSION_SAG,
  SUSPENSION_TOP_Y,
  TUNING as T,
  WHEELS,
  WHEEL_COUNT,
  WHEEL_REST_Y,
  suspensionFor,
} from './tuning';

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);
const ZERO = { x: 0, y: 0, z: 0 };
const IDENTITY = { x: 0, y: 0, z: 0, w: 1 };
const WHEELBASE = T.wheel.halfBase * 2;
const INERTIA_MEAN = (T.inertia.x + T.inertia.z) / 2;
/** Tyre-track half width and how far above the ground it is laid. */
const TREAD_HALF = T.wheel.width * 0.42;
const TRACK_LIFT = 0.035;
/** Antenna bend shared out over its joints, base to tip. */
const WHIP_SHARE = [0.2, 0.36, 0.44];
const S = T.swim;
/** Depth of water over the tyre bottoms at which the rover floats at rest. */
const FLOAT_DEPTH = T.rideHeight - S.floatHeight;
/** Eight directions round a spot, as x, z pairs: where a safe spot is searched for an edge. */
const SAFE_RING = [1, 0, 0.7071, 0.7071, 0, 1, -0.7071, 0.7071, -1, 0, -0.7071, -0.7071, 0, -1, 0.7071, -0.7071];
/** A height at or below this is no ground at all (see NO_GROUND). */
const VOID_BELOW = NO_GROUND + 1;
/** Where a teleport over a void looks for something solid from: above anything a place builds. */
const SEARCH_FROM = 120;
/**
 * The rover is carried round its world this far past `EDGE.reach`, metres, and not on it. The
 * image of where it stands is as far short of the reach as it was past it, and the body keeps
 * single precision (a quarter of a millimetre, as far out as the scene goes): with less than
 * that to spare the image could read as past the reach too, and be carried straight back.
 */
const CARRY_HAIR = 0.002;
/**
 * The chassis's own damping, 1/s: next to none along, a little in spin. Off while the rover is
 * weightless: there its thrusters hold it to a velocity and a yaw rate, and a drag beside them
 * would leave it a little short of both.
 */
const LINEAR_DAMPING = 0.02;
const ANGULAR_DAMPING = 0.4;

/**
 * What each kind of ground gives the wheels to throw. `dust` scales the plume a rolling or
 * sliding tyre raises (0: none at all), `print` how deep a track it leaves (0: none), `burst`
 * the ring of dust under a hop or a landing, `size` the puffs themselves. Loose regolith takes
 * deep prints and throws dust; packed roads and the cleared zone pads progressively less; ice
 * gives a fine spray and a faint scratch; a built deck stays clean (and on a world of decks the
 * places' discs and the roads are decks too).
 */
const FOOTING: Readonly<Record<SurfaceKind, { dust: number; print: number; burst: number; size: number }>> = {
  regolith: { dust: 1, print: 1, burst: 1, size: 1 },
  road: { dust: 0.55, print: 0.55, burst: 1, size: 1 },
  pad: { dust: 0.3, print: 0.3, burst: 0.6, size: 1 },
  sand: { dust: 1.2, print: 1.2, burst: 1.2, size: 1.1 },
  ice: { dust: 0.3, print: 0.22, burst: 0.5, size: 0.7 },
  deck: { dust: 0, print: 0, burst: 0, size: 1 },
  // Molten: it smokes a little under a tyre and keeps no print.
  lava: { dust: 0.45, print: 0, burst: 0.5, size: 0.8 },
  void: { dust: 0, print: 0, burst: 0, size: 1 },
};

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
const clamp01 = (value: number): number => clamp(value, 0, 1);
const smoothstep = (edge0: number, edge1: number, value: number): number => {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent approach factor. */
const approach = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);
const wrapAngle = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));

function setYaw(target: THREE.Quaternion, heading: number): THREE.Quaternion {
  return target.set(0, Math.sin(heading / 2), 0, Math.cos(heading / 2));
}

/**
 * Collision hull: a low belly, a belt around the whole wheel envelope at axle height (the
 * wheels themselves are only rays, so this is what shoves crates and stops at walls) and the deck.
 */
function hullPoints(): Float32Array {
  const { halfBase, radius } = T.wheel;
  const x = HULL_HALF_WIDTH;
  const z = HULL_HALF_LENGTH;
  const belly = T.hull.belly - T.rideHeight;
  const belt = WHEEL_REST_Y + 0.05;
  const crown = WHEEL_REST_Y + radius - 0.04;
  // prettier-ignore
  return new Float32Array([
    -0.6, belly, -0.95,   0.6, belly, -0.95,   -0.6, belly, 0.95,   0.6, belly, 0.95,
    -x, belt, -z,   x, belt, -z,   -x, belt, z,   x, belt, z,
    -x, crown, -halfBase - 0.2,   x, crown, -halfBase - 0.2,   -x, crown, halfBase + 0.2,   x, crown, halfBase + 0.2,
    -0.5, 0.28, -1.2,   0.5, 0.28, -1.2,   -0.5, 0.28, 1.2,   0.5, 0.28, 1.2,
  ]);
}

/**
 * What the rover is fed while it is held still. Not the handbrake: that frees the rear tyres to
 * slide, and a held rover must stay put on a slope. The service brakes are applied instead.
 */
const HELD_INPUT: Readonly<ControlState> = { throttle: 0, steer: 0, brake: false, boost: false, hop: false };

export function createRover(ctx: GameContext): RoverSystem {
  const { rapier, physics, events } = ctx;
  const world = physics.world;

  const rig = buildRoverRig();
  const armour = createArmour(ctx, rig.body.getObjectByName('rover-hull') as THREE.Mesh);
  const group = rig.root;
  // (The whip's joints are named, base first, so that a check can read how it hangs: see `animateBody`.)
  for (let i = 0; i < rig.antenna.length; i++) rig.antenna[i].name = `rover-whip-${i}`;
  ctx.scene.add(group);
  const effects = new RoverEffects(ctx, rig.boostFlare.spill.value, rig.thrusterFlare.spill.value);
  let tune: RoverSetup['suspension'] = STANDARD.suspension;
  let kit = 0;
  let engineHealth = 1;
  let tyreGain = 1;
  let restLength: number = T.suspension.restLength;
  let trailRadius: number = EXHAUST[STANDARD.exhaust].radius;

  /* ------------------------------------------------------------------ physics body */

  const spawn = zoneById(ctx.worlds.current.home).spawn;
  const body = world.createRigidBody(
    rapier.RigidBodyDesc.dynamic()
      .setTranslation(spawn.x, ctx.terrain.heightAt(spawn.x, spawn.z) + T.rideHeight, spawn.z)
      .setRotation(setYaw(new THREE.Quaternion(), spawn.heading))
      .setLinearDamping(LINEAR_DAMPING)
      .setAngularDamping(ANGULAR_DAMPING)
      // Wheel forces are applied by the controller, which does not wake a sleeping chassis.
      .setCanSleep(false)
      .setCcdEnabled(true),
  );

  const hullDesc = rapier.ColliderDesc.convexHull(hullPoints()) ?? rapier.ColliderDesc.cuboid(0.9, 0.3, 1.28);
  hullDesc
    .setMassProperties(T.mass, T.centerOfMass, T.inertia, IDENTITY)
    // Slippery, so scraping a wall or bottoming out does not grab and spin the rover.
    .setFriction(0.18)
    .setFrictionCombineRule(rapier.CoefficientCombineRule.Min)
    .setRestitution(0.08);
  const hull = world.createCollider(hullDesc, body);
  const deckBox = T.hull.deck;
  const deck = world.createCollider(
    rapier.ColliderDesc.cuboid(deckBox.halfX, deckBox.halfY, deckBox.halfZ)
      .setTranslation(0, deckBox.y, deckBox.z)
      .setDensity(0)
      .setFriction(0.4)
      .setRestitution(0.08),
    body,
  );
  physics.watchImpacts(hull, 'rover');
  // (The moon's weight on every world: the threshold is a size of blow, not a share of the load.)
  physics.watchImpacts(deck, 'rover', T.mass * GRAVITY * 6);
  const handle = physics.track(body, group);

  const vehicle = world.createVehicleController(body);
  vehicle.indexUpAxis = 1;
  vehicle.setIndexForwardAxis = 2;
  const hardPoint = { x: 0, y: SUSPENSION_TOP_Y, z: 0 };
  WHEELS.forEach((wheel, i) => {
    hardPoint.x = wheel.x;
    hardPoint.z = wheel.z;
    // With the axle along +X a positive engine force pushes towards -Z, the rover's forward.
    vehicle.addWheel(hardPoint, DOWN, { x: 1, y: 0, z: 0 }, T.suspension.restLength, T.wheel.radius);
    vehicle.setWheelMaxSuspensionTravel(i, T.suspension.travel);
    vehicle.setWheelSideFrictionStiffness(i, T.grip.side);
    // The spring and damper rates, the force cap and the grip depend on the world: see `applyWorld`.
  });
  const rayFilter = rapier.QueryFilterFlags.EXCLUDE_SENSORS;
  /** Straight down from the chassis: what a weightless rover would sink onto (see `stepWeightless`). */
  const floorRay = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });

  /* ------------------------------------------------------------------------- state */

  // Simulation state, refreshed at the top of every fixed step.
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const linvel = new THREE.Vector3();
  const angvel = new THREE.Vector3();
  const fwd = new THREE.Vector3(0, 0, -1);
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3(1, 0, 0);
  const prevLinvel = new THREE.Vector3();
  /** Smoothed chassis-frame acceleration: x to the right, z backwards. */
  const accel = new THREE.Vector3();
  /** Average contact normal under the wheels, as of the last fixed step. */
  const groundNormal = new THREE.Vector3(0, 1, 0);

  // Reused scratch for Rapier getters/setters and vector maths.
  const rv = { x: 0, y: 0, z: 0 };
  const rq = { x: 0, y: 0, z: 0, w: 1 };
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const v3 = new THREE.Vector3();
  const q1 = new THREE.Quaternion();
  const q2 = new THREE.Quaternion();

  const wheelContact = new Uint8Array(WHEEL_COUNT);
  const wheelLength = new Float32Array(WHEEL_COUNT).fill(T.suspension.restLength);
  const wheelSlip = new Float32Array(WHEEL_COUNT);
  /** 1 on ground a tyre can grip, fading to 0 on a wall. */
  const wheelBite = new Float32Array(WHEEL_COUNT).fill(1);
  const wheelRoll = new Float32Array(WHEEL_COUNT);
  const visualLength = new Float32Array(WHEEL_COUNT);
  const spinRate = new Float32Array(WHEEL_COUNT);
  const wheelSpin = new Float32Array(WHEEL_COUNT);
  const dustDebt = new Float32Array(WHEEL_COUNT);

  /**
   * Gravity where the rover stands, m/s² (magnitude), the same as a multiple of the moon's, and
   * how the rover handles there: the world's `feel` with its defaults filled in. See `applyWorld`.
   */
  let gravity = GRAVITY;
  let weight = 1;
  let feel = ctx.worlds.current.feel;
  let topSpeed: number = T.drive.topSpeed;
  let boostSpeed: number = T.drive.boostSpeed;
  let brakeRate: number = T.drive.brake;
  let hillAssist = 0;
  /** Cap on the fall speed, m/s; 0 for none. */
  let sink = 0;
  let airSteer = 0;
  let boostRefill = 1;
  /** Below this height the rover has fallen off the world it is on, and how it is put back. */
  let fallY = ctx.worlds.current.fallY;
  let recallSafe = false;
  /** A world of decks: its places' discs and its roads are built platforms too. */
  let decks = false;
  /** How deep its decks are (PlatformGroundDef.thickness); 0 on open ground. */
  let deckDepth = 0;
  /** See RoverApi.setGrip. */
  let gripScale = 1;
  /** The gravity scale the chassis carries on this world (see `applyWorld`): what a weightless rover gets back. */
  let gravityScale = 1;

  /** See RoverApi.addPush. `push` is what blew on the rover on the last step, before the wheels' share. */
  const pushes: RoverPush[] = [];
  const push = new THREE.Vector3();
  const pushOut = { x: 0, y: 0, z: 0 };
  /** The part of the push the rover felt on the last step that lies along the ground, m/s². */
  let pushAlong = 0;
  /** What the pushes of the last step ask of the front wheels: each one's `steer` share of it, summed, m/s² in scene axes (see `veer`). */
  let veerX = 0;
  let veerZ = 0;
  /** The largest `whip` among the pushes of the last step, radians per m/s²: 0 when none asks (see `animateBody`). */
  let whipGain = 0;

  /**
   * Where the rover last stood safely (see `noteSafe`), a ring of spots: position of the
   * chassis centre's footprint on the ground, heading, and the moment it was taken.
   */
  const safeX = new Float64Array(T.safe.slots);
  const safeY = new Float64Array(T.safe.slots);
  const safeZ = new Float64Array(T.safe.slots);
  const safeH = new Float64Array(T.safe.slots);
  const safeAt = new Float64Array(T.safe.slots).fill(-Infinity);
  const safeTried = new Uint8Array(T.safe.slots);
  let safeNext = 0;
  let safeWait = 0;
  /** Seconds of simulation, and the last moment at least two wheels touched. */
  let clock = 0;
  let groundedAt = 0;

  let steerAngle = 0;
  let contacts = 0;
  /** Wheels that stand on something a tyre can grip (a wheel whose ray found the side of a deck touches, and stands on nothing). */
  let footed = 0;
  let grounded = true;
  let airTime = 0;
  let sinceGround = 0;
  let hopBuffer = 0;
  let hopCooldown = 0;
  let boostEnergy = 1;
  /** See RoverApi.setHeld. */
  let held = false;
  let heldForRun = false;
  let parkedForExpedition = false;
  /** See RoverApi.setStowed: the body is out of the simulation and nothing of the rover is drawn. */
  let stowed = false;
  /** See RoverApi.setWeightless: no gravity, no wheels, level; and how it moves there (a `WeightlessSpec` with its defaults filled in). */
  let weightless = false;
  let landingTime = 0;
  /** See RoverApi.setSheltered: set, and not yet used by a step (`applyPushes` reads it and forgets it). */
  let sheltered = false;
  /** What is left of the drive under the pushes of the last step that are weight (RoverPush.laden): g / (g + what they press down with); 1 with none. */
  let laden = 1;
  const drift: Required<WeightlessSpec> = {
    speed: T.weightless.speed,
    reverse: T.weightless.reverse,
    climb: T.weightless.climb,
    turn: T.weightless.turn,
    response: T.weightless.response,
    spin: T.weightless.spin,
  };
  let boostActive = false;
  let boostSpent = false;
  let boostWait = 0;
  let braking = false;
  let handbrake = false;
  let tiltedTime = 0;
  /** Depth of water over the tyre bottoms (see FLOAT_DEPTH); zero or less out of the water. */
  let draught = 0;
  /** Buoyancy as a share of the rover's weight, and how far the hull itself is in the water, 0 … 1. */
  let lift = 0;
  let hullWet = 0;
  let swimming = false;
  /** In the water at all: armed again once the rover has been clear of it, so each entry splashes once. */
  let wading = false;
  /** Seconds left in which coming back down into the water counts as the end of a dolphin leap. */
  let leapTime = 0;
  let sinceAfloat = 0;
  /** Rudder sense, eased between +1 and -1 so that steering does not flip the moment the hull backs up. */
  let rudderSense = 1;
  /** Which way the hull is being eased past something it is pressed against: +1 to its right, -1 to its left. */
  let slipSide = 0;
  /** Seconds since the hull last pressed on it; the side is kept for a moment so that it cannot dither. */
  let slipIdle = 0;
  /** Seconds of dripping left after climbing out. */
  let dripTime = 0;
  let outside = false;
  /** Seconds spent beyond the drivable radius since the rover last left it. */
  let outsideTime = 0;
  /** Seconds the chassis has been under the ground. */
  let buriedTime = 0;
  /** Seconds it has been hung up, going nowhere: every wheel in the air, or belly down on a deck's edge. */
  let strandedTime = 0;
  /** Seconds it has been asked to drive ahead, and back, while wedged beside a void and going nowhere (worlds of decks). */
  let wedgedAhead = 0;
  let wedgedBack = 0;
  /** Where that count began. */
  let wedgedX = 0;
  let wedgedZ = 0;
  let signalSent = -1;
  let signalClock = 0;
  const signal = { amount: 0 };
  /** The rover is past the reach of a world that ends in its own curve, or RING.hold past an end of a ring (contract/ring.ts): this step ends with it carried round (see `carry`). */
  let carryDue = false;
  /** The vector of a carry or of a shift, as 'rover:shift' hands it on with who made it (one object, reused), and where the edge's carry leads. */
  const shift: { dx: number; dz: number; dy: number; by: 'edge' | 'carry' | 'ring' } = { dx: 0, dz: 0, dy: 0, by: 'edge' };
  const image = { x: 0, z: 0 };

  let recovering = false;
  let recoverT = 0;
  const recoverFromP = new THREE.Vector3();
  const recoverToP = new THREE.Vector3();
  const recoverFromQ = new THREE.Quaternion();
  const recoverToQ = new THREE.Quaternion();

  // Presentation state.
  const position = group.position;
  const quaternion = group.quaternion;
  const velocity = new THREE.Vector3();
  const forward = new THREE.Vector3(0, 0, -1);
  let heading = spawn.heading;
  let speed = 0;
  let thrust = 0;
  let flightPower = 0;
  let boostGlow = 0;
  let tailLevel = 0.5;
  let headYaw = 0;
  /** The head is told where to look (RoverApi.setGaze): the cockpit view looks through it. */
  let gazeHeld = false;
  /** The sprung body's lean as last drawn (RoverApi.sway). */
  const sway = { pitch: 0, roll: 0 };
  let headPitch = 0;
  let blinkIn = 2.5;
  let blink = 0;
  let idleTime = 0;
  let leanX = 0;
  let leanZ = 0;
  let leanXVel = 0;
  let leanZVel = 0;
  let whipX = 0;
  let whipZ = 0;
  let whipXVel = 0;
  let whipZVel = 0;
  const tailColor = new THREE.Color().copy(rig.tailLight.color);
  const terrainNormal = new THREE.Vector3(0, 1, 0);
  rig.head.rotation.order = 'YXZ';
  let ghostGeometry: THREE.BufferGeometry | null = null;

  /* ----------------------------------------------------------------------- helpers */

  function readBody(): void {
    const t = body.translation(rv);
    pos.set(t.x, t.y, t.z);
    const r = body.rotation(rq);
    quat.set(r.x, r.y, r.z, r.w);
    const lv = body.linvel(rv);
    linvel.set(lv.x, lv.y, lv.z);
    const av = body.angvel(rv);
    angvel.set(av.x, av.y, av.z);
    fwd.set(0, 0, -1).applyQuaternion(quat);
    up.set(0, 1, 0).applyQuaternion(quat);
    right.set(1, 0, 0).applyQuaternion(quat);
  }

  /** Heading of the chassis even when it is standing on its nose or tail. */
  function currentHeading(): number {
    if (Math.abs(fwd.y) < 0.9) return Math.atan2(-fwd.x, -fwd.z);
    // Nose up: the belly faces forward. Nose down: the roof does.
    return fwd.y > 0 ? Math.atan2(up.x, up.z) : Math.atan2(-up.x, -up.z);
  }

  function setBoost(active: boolean): void {
    if (boostActive === active) return;
    boostActive = active;
    events.emit('rover:boost', { active });
  }

  /** Put the chassis at an exact pose, at rest, and make every dependent bit of state agree. */
  function setPose(p: THREE.Vector3, q: THREE.Quaternion): void {
    body.setTranslation(p, true);
    body.setRotation(q, true);
    body.setLinvel(ZERO, true);
    body.setAngvel(ZERO, true);
    body.resetForces(true);
    body.resetTorques(true);
    group.position.copy(p);
    group.quaternion.copy(q);
    handle.snap();
    readBody();
    prevLinvel.set(0, 0, 0);
    accel.set(0, 0, 0);
    velocity.set(0, 0, 0);
    forward.copy(fwd);
    heading = currentHeading();
    speed = 0;
  }

  /** Still water level over (x, z); -Infinity on dry land (and if the water system did not come up). */
  const waterLevel = (x: number, z: number): number => (ctx.water ? ctx.water.levelAt(x, z) : -Infinity);
  /** The surface a thing floats on: the still level and whatever lifts it just now (a wave: WaterApi.lift). -Infinity on dry land. */
  const surfaceLevel = (x: number, z: number): number => waterLevel(x, z) + liftAt(x, z);

  function setSwimming(active: boolean): void {
    if (swimming === active) return;
    swimming = active;
    events.emit('rover:swim', { active });
  }

  /*
   * Where the hull presses on something fixed that stands in its way: the span of the contact
   * points across the chassis (metres to the right of its centre line). `pressAhead` fills it in.
   */
  let pressed = false;
  let pressLeft = 0;
  let pressRight = 0;
  let pressX = 0;
  let pressZ = 0;
  const pressNormal = { x: 0, y: 0, z: 0 };
  const pressPoint = { x: 0, y: 0, z: 0 };
  const heightField = rapier.ShapeType.HeightField;
  const onPressManifold = (manifold: RAPIER.TempContactManifold, flipped: boolean): void => {
    // The normal runs from the pair's first shape to its second; `flipped` says the hull is the second.
    const n = manifold.normal(pressNormal);
    if ((n.x * pressX + n.z * pressZ) * (flipped ? -1 : 1) < 0.6) return;
    for (let i = manifold.numSolverContacts() - 1; i >= 0; i--) {
      const p = manifold.solverContactPoint(i, pressPoint);
      if (!p) continue;
      const across = (p.x - pos.x) * right.x + (p.y - pos.y) * right.y + (p.z - pos.z) * right.z;
      pressLeft = pressed ? Math.min(pressLeft, across) : across;
      pressRight = pressed ? Math.max(pressRight, across) : across;
      pressed = true;
    }
  };
  const onPressPair = (other: RAPIER.Collider): void => {
    // Loose things are simply pushed along, and the bed is no obstacle: only what is built counts.
    const owner = other.parent();
    if (other.isSensor() || other.shapeType() === heightField || (owner !== null && !owner.isFixed())) return;
    world.contactPair(hull, other, onPressManifold);
  };
  /** Find what the hull is pressed against in the direction (dx, dz) on the ground plane. */
  function pressAhead(dx: number, dz: number): boolean {
    pressed = false;
    pressX = dx;
    pressZ = dz;
    world.contactPairsWith(hull, onPressPair);
    return pressed;
  }

  /**
   * Stand the chassis on the ground under its four wheels at (x, z): tilts `q` (already turned
   * to the heading) to the slope there and returns the height for the chassis origin. Put down
   * level on a slope, the rover would drop onto two wheels and roll off before the brakes had
   * hold of it. Level ground gives exactly the level pose; ground too steep to park on does
   * too, and the rover is left to slide off it as it always was.
   */
  function standOn(x: number, z: number, h: number, ground: number, q: THREE.Quaternion): number {
    const sin = Math.sin(h);
    const cos = Math.cos(h);
    const { halfTrack, halfBase } = T.wheel;
    // On the ground plane the rover's right is (cos, -sin) and its back (sin, cos).
    const rx = cos * halfTrack;
    const rz = -sin * halfTrack;
    const bx = sin * halfBase;
    const bz = cos * halfBase;
    const terrain = ctx.terrain;
    const frontLeft = terrain.heightAt(x - rx - bx, z - rz - bz);
    const frontRight = terrain.heightAt(x + rx - bx, z + rz - bz);
    const rearLeft = terrain.heightAt(x - rx + bx, z - rz + bz);
    const rearRight = terrain.heightAt(x + rx + bx, z + rz + bz);
    // Rise per metre towards the nose, and towards the right-hand wheels.
    const climb = (frontLeft + frontRight - rearLeft - rearRight) / (4 * halfBase);
    const bank = (frontRight + rearRight - frontLeft - rearLeft) / (4 * halfTrack);
    v2.set(climb * sin - bank * cos, 1, climb * cos + bank * sin).normalize();
    if (v2.y > 0.9999 || v2.y < T.drive.slopeFull) return ground + T.rideHeight;
    q.premultiply(q2.setFromUnitVectors(WORLD_UP, v2));
    // The origin rides `rideHeight` off the plane the wheels stand on, measured square to it.
    return (frontLeft + frontRight + rearLeft + rearRight) / 4 + T.rideHeight / v2.y;
  }

  function place(x: number, z: number, h: number, surfaceY?: number): void {
    armour.clear();
    // Whatever places the rover puts it on something: its weight is back first, so that
    // whoever hears of the move finds a rover that stands (see RoverApi.setWeightless).
    endWeightless();
    sheltered = false;
    // On the ground (or the solid surface the caller names), or afloat where the water is deep
    // enough to carry the hull.
    const found = ctx.terrain.heightAt(x, z);
    // Where there is no ground and nothing was named, the level every world's discs lie at:
    // whatever happens next is then a short fall, not a start under the world.
    const bare = found <= VOID_BELOW;
    const ground = bare ? 0 : found;
    const onDeck = surfaceY !== undefined && Number.isFinite(surfaceY) && (bare || surfaceY > found);
    let standing = (onDeck ? surfaceY : ground) + T.rideHeight;
    const floating = surfaceLevel(x, z) + S.floatHeight;
    setYaw(q1, h);
    // On open ground the rover stands on the slope as it finds it; a deck is level, and so is the water.
    if (!onDeck && floating <= standing) standing = standOn(x, z, h, ground, q1);
    v1.set(x, Math.max(standing, floating), z);
    setPose(v1, q1);
    setBoost(false);
    boostGlow = thrust = 0;
    recovering = false;
    steerAngle = 0;
    // (What the pushes asked of the wheels and the whip where it stood, they have not asked here.)
    veerX = veerZ = 0;
    whipGain = 0;
    draught = floating > standing ? FLOAT_DEPTH : 0;
    lift = draught > 0 ? 1 : 0;
    hullWet = lift;
    wading = draught > 0;
    leapTime = 0;
    sinceAfloat = 0;
    rudderSense = 1;
    slipSide = 0;
    dripTime = 0;
    setSwimming(draught > 0);
    contacts = swimming ? 0 : WHEEL_COUNT;
    grounded = !swimming;
    groundNormal.set(0, 1, 0);
    airTime = 0;
    sinceGround = 0;
    hopBuffer = 0;
    tiltedTime = 0;
    outsideTime = 0;
    buriedTime = 0;
    strandedTime = 0;
    wedgedAhead = wedgedBack = 0;
    wheelContact.fill(swimming ? 0 : 1);
    wheelSlip.fill(0);
    wheelBite.fill(1);
    wheelRoll.fill(0);
    spinRate.fill(0);
    for (let i = 0; i < WHEEL_COUNT; i++) {
      wheelLength[i] = SUSPENSION_TOP_Y - WHEEL_REST_Y;
      visualLength[i] = wheelLength[i];
    }
    leanX = leanZ = leanXVel = leanZVel = 0;
    effects.reset();
    // Wherever it stood before belongs to another journey.
    forgetSafe();
    groundedAt = clock;
    // Standing on another world now: say so. This is how worlds change, whoever moved the rover
    // (a flight, fast travel, a test); the handling follows through 'world:change' below.
    const there = ctx.worlds.at(x, z);
    if (there !== ctx.worlds.current) ctx.worlds.enter(there.id);
  }

  /** What the ground at (x, z) gives the wheels to throw (see FOOTING). */
  function footingAt(x: number, z: number): (typeof FOOTING)[SurfaceKind] {
    const kind = ctx.terrain.surfaceAt(x, z);
    return FOOTING[decks && (kind === 'pad' || kind === 'road') ? 'deck' : kind];
  }

  /** Ring of dust under the rover, if it is standing on (or just above) ground that gives any. */
  function kickDust(count: number, speed: number, size: number): void {
    const floor = ctx.terrain.heightAt(pos.x, pos.z);
    if (Math.abs(pos.y - T.rideHeight - floor) > 0.7 || surfaceLevel(pos.x, pos.z) > floor) return;
    const footing = footingAt(pos.x, pos.z);
    if (footing.burst > 0) effects.burst(pos.x, floor, pos.z, count * footing.burst, speed, size * footing.size);
  }

  /** The place to return to from (x, z): the nearest on the world the rover is on, its home if it has none. */
  function nearestZone(x: number, z: number): ZoneDef {
    const here = ctx.worlds.current;
    let best = zoneById(here.home);
    let bestDistance = Infinity;
    for (const zone of here.zones) {
      const distance = Math.hypot(zone.spawn.x - x, zone.spawn.z - z);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = zone;
      }
    }
    return best;
  }

  function respawn(cause: RespawnCause = 'recall'): void {
    if (stowed) return;
    // (The zone on record is refreshed once a frame: just after a flight it can still name a
    // place on the world left behind.)
    const inside = ctx.state.zone ? zoneById(ctx.state.zone) : null;
    const zone = inside && inside.world === ctx.worlds.current.id ? inside : nearestZone(pos.x, pos.z);
    place(zone.spawn.x, zone.spawn.z, zone.spawn.heading);
    thrust = 1;
    kickDust(14, 2.4, 0.13);
    events.emit('rover:respawn', { cause });
  }

  /** Forget where the rover stood. */
  function forgetSafe(): void {
    safeAt.fill(-Infinity);
    safeWait = 0;
  }

  /**
   * Could the rover stand at (x, z) with its wheels at height `y`? There is ground there, at
   * that height (so not a roof, a float or something a place built, which may since have
   * moved), and ground all round it with no drop and no step.
   */
  function standable(x: number, z: number, y: number): boolean {
    const terrain = ctx.terrain;
    const here = terrain.heightAt(x, z);
    if (here <= VOID_BELOW || Math.abs(here - y) > T.safe.onGround) return false;
    for (let i = 0; i < SAFE_RING.length; i += 2) {
      const near = terrain.heightAt(x + SAFE_RING[i] * T.safe.clear, z + SAFE_RING[i + 1] * T.safe.clear);
      if (near <= VOID_BELOW || Math.abs(near - here) > T.safe.step) return false;
    }
    return true;
  }

  /** The push a rover standing still on its wheels at `p` would feel along level ground, m/s². */
  function pushAt(p: THREE.Vector3): number {
    const here = ctx.worlds.current.id;
    let x = 0;
    let z = 0;
    for (let i = 0; i < pushes.length; i++) {
      const one = pushes[i];
      if (one.world !== undefined && one.world !== here) continue;
      pushOut.x = pushOut.y = pushOut.z = 0;
      try {
        one.sample(p, ZERO, pushOut);
      } catch {
        // (A push that fails is dealt with where it is applied: see `applyPushes`.)
        continue;
      }
      const share = clamp01(one.grounded ?? 1);
      x += pushOut.x * share;
      z += pushOut.z * share;
    }
    const all = Math.hypot(x, z);
    return Number.isFinite(all) ? Math.min(all, T.push.max) : 0;
  }

  /**
   * Remember where the rover stands, if it stands safely: all four wheels on the ground itself,
   * level, inside the world's radius, clear of every edge, and where no wind or pull would
   * move it off its brakes. Looked at a few times a second, on worlds that put a fallen rover
   * back where it stood.
   */
  function noteSafe(dt: number): void {
    safeWait -= dt;
    if (safeWait > 0) return;
    safeWait = T.safe.every;
    if (contacts < WHEEL_COUNT || up.y < T.safe.upright || draught > 0) return;
    if (Math.abs(linvel.y) > T.safe.maxClimb || pushAlong > T.drive.park * weight) return;
    const here = ctx.worlds.current;
    if (Math.hypot(pos.x - here.center[0], pos.z - here.center[1]) > here.radius - T.safe.clear) return;
    if (!standable(pos.x, pos.z, pos.y - T.rideHeight / up.y)) return;
    safeX[safeNext] = pos.x;
    safeY[safeNext] = ctx.terrain.heightAt(pos.x, pos.z);
    safeZ[safeNext] = pos.z;
    safeH[safeNext] = currentHeading();
    safeAt[safeNext] = clock;
    safeNext = (safeNext + 1) % T.safe.slots;
  }

  /**
   * Belly down on the edge of a deck: part of the rover is over the void and the chassis has
   * sunk onto the deck beside it, so the wheels that still touch are not carrying it. (Looked
   * at only while the rover is going nowhere with a wheel off the ground, on a world of decks.)
   */
  function onEdge(): boolean {
    const terrain = ctx.terrain;
    const here = terrain.heightAt(pos.x, pos.z);
    let over = here <= VOID_BELOW;
    let deck = over ? -Infinity : here;
    for (let i = 0; i < SAFE_RING.length; i += 2) {
      const near = terrain.heightAt(pos.x + SAFE_RING[i] * T.limits.edgeReach, pos.z + SAFE_RING[i + 1] * T.limits.edgeReach);
      if (near <= VOID_BELOW) over = true;
      else if (near > deck) deck = near;
    }
    // (With no deck in reach it hangs on something a place built: only the first rule applies.)
    return over && pos.y - T.rideHeight < deck - T.limits.sunk;
  }

  /** Part of the rover is over the void: no ground under its centre, or none somewhere within `edgeReach` of it. */
  function besideVoid(): boolean {
    const terrain = ctx.terrain;
    if (terrain.heightAt(pos.x, pos.z) <= VOID_BELOW) return true;
    for (let i = 0; i < SAFE_RING.length; i += 2) {
      if (terrain.heightAt(pos.x + SAFE_RING[i] * T.limits.edgeReach, pos.z + SAFE_RING[i + 1] * T.limits.edgeReach) <= VOID_BELOW) return true;
    }
    return false;
  }

  /** Nothing solid stands over the spot now (a prop that rolled there, something a place has since moved in). */
  function clearAbove(x: number, y: number, z: number, h: number): boolean {
    const sin = Math.sin(h);
    const cos = Math.cos(h);
    const { halfTrack, halfBase } = T.wheel;
    const reach = T.safe.headroom - T.safe.onGround;
    for (let i = 0; i < 5; i++) {
      // The centre, then the four wheels.
      const side = i === 0 ? 0 : i % 2 === 0 ? halfTrack : -halfTrack;
      const back = i === 0 ? 0 : i > 2 ? halfBase : -halfBase;
      v3.set(x + cos * side + sin * back, y + T.safe.headroom, z - sin * side + cos * back);
      if (physics.castRay(v3, DOWN, reach, body)) return false;
    }
    return true;
  }

  /**
   * The rover fell off its world. Where the world says so it is put back where it last stood
   * safely, facing as it faced: on the newest spot that is old enough to leave room for
   * another try, and still good (the ground has not gone, nothing stands on it, no wind would
   * carry the rover straight off it). Otherwise, and when no such spot is left, at the nearest
   * place.
   */
  function recall(cause: RespawnCause): void {
    if (stowed) return;
    if (recallSafe) {
      const here = ctx.worlds.current;
      const limit = groundedAt - T.safe.back;
      safeTried.fill(0);
      for (let n = 0; n < T.safe.slots; n++) {
        let pick = -1;
        let best = -Infinity;
        for (let i = 0; i < T.safe.slots; i++) {
          if (safeTried[i] === 1 || safeAt[i] === -Infinity) continue;
          // Old enough: the newest of those. Failing them, the oldest of the rest.
          const score = safeAt[i] <= limit ? 1e9 + safeAt[i] : -safeAt[i];
          if (score > best) {
            best = score;
            pick = i;
          }
        }
        if (pick < 0) break;
        safeTried[pick] = 1;
        const x = safeX[pick];
        const y = safeY[pick];
        const z = safeZ[pick];
        const h = safeH[pick];
        if (Math.hypot(x - here.center[0], z - here.center[1]) > here.radius) continue;
        if (!standable(x, z, y) || !clearAbove(x, y, z, h)) continue;
        if (pushAt(v3.set(x, y + T.rideHeight, z)) > T.drive.park * weight) continue;
        place(x, z, h);
        // The spot it stands on is the one to come back to, should it go straight over again.
        safeX[0] = x;
        safeY[0] = y;
        safeZ[0] = z;
        safeH[0] = h;
        safeAt[0] = clock - T.safe.back;
        safeNext = 1;
        thrust = 1;
        kickDust(14, 2.4, 0.13);
        events.emit('rover:respawn', { cause });
        return;
      }
    }
    respawn(cause);
  }

  /** Stand the rover back on its wheels where it is, a little above the surface it lies on. */
  function rightInPlace(): void {
    tiltedTime = 0;
    v1.set(pos.x, pos.y + 0.2, pos.z);
    const hit = physics.castRay(v1, DOWN, 8, body);
    const floor = ctx.terrain.heightAt(pos.x, pos.z);
    // (Over a void with nothing under it there is nothing to stand on: righted where it is.)
    const surface = hit ? hit.point.y : floor > VOID_BELOW ? floor : pos.y - T.rideHeight;
    const afloat = surfaceLevel(pos.x, pos.z) + S.floatHeight;
    recoverToP.set(pos.x, Math.max(surface + T.rideHeight, afloat) + T.recover.lift, pos.z);
    setYaw(recoverToQ, currentHeading());
    setBoost(false);
    thrust = 1;
    effects.reset();
    kickDust(12, 2, 0.12);
    if (ctx.reducedMotion) {
      setPose(recoverToP, recoverToQ);
      return;
    }
    recoverFromP.copy(pos);
    recoverFromQ.copy(quat);
    recoverT = 0;
    recovering = true;
  }

  /** Carry the chassis along the righting arc; the solver is overridden until it is upright. */
  function stepRecovery(dt: number): void {
    recoverT = Math.min(1, recoverT + dt / T.recover.duration);
    const e = recoverT * recoverT * (3 - 2 * recoverT);
    v1.lerpVectors(recoverFromP, recoverToP, e);
    v1.y += Math.sin(e * Math.PI) * 0.3;
    q1.slerpQuaternions(recoverFromQ, recoverToQ, e);
    body.setTranslation(v1, true);
    body.setRotation(q1, true);
    body.setLinvel(ZERO, true);
    body.setAngvel(ZERO, true);
    contacts = 0;
    grounded = false;
    wheelContact.fill(0);
    wheelLength.fill(restLength);
    thrust = Math.max(thrust, 0.8);
    if (recoverT >= 1) {
      recovering = false;
      prevLinvel.set(0, 0, 0);
      airTime = 0;
    }
  }

  /** In the air with no ground to come down on: past the edge of a world of decks, over a gap. */
  function falling(): boolean {
    return contacts === 0 && !swimming && ctx.terrain.heightAt(pos.x, pos.z) <= VOID_BELOW;
  }

  /**
   * Round the world (src/contract/edge.ts). `EDGE.reach` past the radius of a world that ends
   * in its own curve the chassis is moved to the mirror point on the far side, and that is all
   * that happens to it: its height, its attitude, its speed and its spin are the ones it had,
   * on its wheels or in the air. No speed is asked for: the image of a point past the reach
   * lies short of it, so a rover creeping along the reach is carried once and not back (see
   * CARRY_HAIR). Round a ring (src/contract/ring.ts) the image is one length back along it.
   *
   * It is the last thing a fixed step does, and the step is a whole one: the wheels, the
   * pushes and everything else were worked out where the chassis stood, and the physics then
   * steps it from the far side, over ground that is the same level ground. (Moved first and
   * solved there, the wheels would lean on the engine having the moved body's centre of mass
   * and the ground under it ready within the step; moved without being solved at all, the
   * suspension would miss a step and dip.)
   *
   * What is drawn moves by the same vector and is not snapped to the body: the part of a step
   * not yet shown stays as it was. Whatever follows the rover hears the vector ('rover:shift')
   * and adds it there and then. Of what the rover itself keeps, only two things are places
   * that go with it: what it has laid and thrown (`effects.shift`), and where a count of being
   * wedged began. The rest is directions, speeds and times, or is read again from the body.
   * Where it last stood safely are places in the world and stay where they are.
   */
  function carry(here: WorldDef): void {
    if (!(ringLength(here) > 0 ? ringImage(here, pos.x, pos.z, image) : edgeImage(here, pos.x, pos.z, image))) return;
    const fromX = pos.x;
    const fromZ = pos.z;
    rv.x = image.x;
    rv.y = pos.y;
    rv.z = image.z;
    body.setTranslation(rv, true);
    readBody();
    // The vector is the move the body made of it (it keeps fewer digits than the sum does),
    // so that everything else is moved by exactly as much as the chassis.
    const dx = pos.x - fromX;
    const dz = pos.z - fromZ;
    group.position.x += dx;
    group.position.z += dz;
    handle.shift(dx, dz);
    wedgedX += dx;
    wedgedZ += dz;
    effects.shift(dx, dz);
    armour.shift(dx, 0, dz);
    shift.dx = dx;
    shift.dz = dz;
    shift.dy = 0;
    shift.by = ringLength(here) > 0 ? 'ring' : 'edge';
    events.emit('rover:shift', shift);
  }

  /** See RoverApi.shift: the edge's carry, by any vector, for whoever carries the rover. */
  function shiftBy(dx: number, dy: number, dz: number): void {
    if (stowed || !Number.isFinite(dx + dy + dz) || (dx === 0 && dy === 0 && dz === 0)) return;
    const fromX = pos.x;
    const fromY = pos.y;
    const fromZ = pos.z;
    rv.x = pos.x + dx;
    rv.y = pos.y + dy;
    rv.z = pos.z + dz;
    body.setTranslation(rv, true);
    readBody();
    const mx = pos.x - fromX;
    const my = pos.y - fromY;
    const mz = pos.z - fromZ;
    group.position.x += mx;
    group.position.y += my;
    group.position.z += mz;
    handle.shift(mx, mz, my);
    wedgedX += mx;
    wedgedZ += mz;
    // (A lift's platform carries it straight up sixty times a second: what it has laid is rewritten only for a move along the ground.)
    if (mx !== 0 || mz !== 0) effects.shift(mx, mz);
    armour.shift(mx, my, mz);
    // A righting in progress is an arc between two places: both go with the rover, or the arc would pull it back to where it began.
    if (recovering) {
      recoverFromP.x += mx;
      recoverFromP.y += my;
      recoverFromP.z += mz;
      recoverToP.x += mx;
      recoverToP.y += my;
      recoverToP.z += mz;
    }
    forgetSafe();
    shift.dx = mx;
    shift.dz = mz;
    shift.dy = my;
    shift.by = 'carry';
    events.emit('rover:shift', shift);
  }

  /**
   * The edge of the world. Past the drivable radius the signal fades, with distance and with
   * time spent out there, and the rover is recalled when either runs out. A world that ends in
   * its own curve has no such edge: nothing fades, and `EDGE.reach` past the radius its rover
   * is carried round (`carry`). A ring has no edge along itself either: RING.hold past an end
   * the rover is carried one length round, and one found RING.slack further out than that was
   * put there and is recalled. On every world a rover under the ground or below the world is
   * put back. Returns true if the rover was put back: its step ends there. A carry is not
   * that: it is only noted here (`carryDue`), the step goes on, and ends with it.
   */
  function checkLimits(dt: number): boolean {
    carryDue = false;
    const here = ctx.worlds.current;
    const dx = pos.x - here.center[0];
    const dz = pos.z - here.center[1];
    const distance = Math.hypot(dx, dz);
    const beyond = distance > here.radius;
    const round = edgeFall(here) !== null;
    // A ring (src/contract/ring.ts) has no edge along itself either: its range is half its length each way, and its walls hold the rest.
    const ring = ringLength(here);
    const along = Math.abs(dz);
    outsideTime = beyond && !round && ring === 0 ? outsideTime + dt : 0;
    // The ground is a surface, not a solid: squeezed through it (or put inside something that
    // pushed it through), the rover would sit under the world with nothing to drive on.
    // (Under a deck is not in it: a rover well below a slab is falling past it, and that fall
    // ends at `fallY`, or wherever its world's pack ends it: Saturn's pulls it in to the planet.)
    const floor = ctx.terrain.heightAt(pos.x, pos.z);
    const below = decks && pos.y < floor - deckDepth - T.limits.buriedBelow;
    buriedTime = pos.y < floor - T.limits.buried && !below ? buriedTime + dt : 0;
    // Out of range, under the ground or off the world: back to the nearest place, or to where
    // it last stood. A fast fall off an outer edge crosses the recall radius long before it
    // is below `fallY`: it is the same fall, ends the same way, and is told as one.
    // (Under the ground or below the world is the net on every world, the round ones too.)
    const fell = buriedTime >= T.limits.buriedDwell || pos.y < fallY;
    // Round a world that ends in its own curve the reach is all the range there is, and it is
    // never run out of: a step past it the rover is on the far side. One found further out
    // than a step or a throw could take it (`EDGE.slack`) did not drive there, it was put
    // there: that one is out of range, as on any other world. (Its recall radius is not
    // asked: it lies short of the reach.) The same along a ring, with RING.hold for the reach
    // and RING.slack for the slack. A rover put away is not looked at: its step ends before
    // this.
    const past = distance - here.radius;
    const lost = ring > 0 ? along > ring / 2 + RING.hold + RING.slack : round ? past > EDGE.reach + EDGE.slack : distance > here.recallRadius || outsideTime >= T.limits.dwell;
    if (fell || lost) {
      recall(fell || falling() ? 'fall' : 'range');
      return true;
    }
    carryDue = (round && past > EDGE.reach + CARRY_HAIR) || (ring > 0 && along > ring / 2 + RING.hold);
    if (beyond && !round && ring === 0) {
      const depth = (distance - here.radius) / (here.recallRadius - here.radius);
      const amount = clamp01(Math.max(depth, outsideTime / T.limits.dwell));
      signalClock += dt;
      if (!outside || Math.abs(amount - signalSent) > 0.004 || signalClock > 0.5) {
        outside = true;
        signalSent = amount;
        signalClock = 0;
        signal.amount = amount;
        events.emit('rover:signal', signal);
      }
    } else if (outside) {
      outside = false;
      signalSent = -1;
      signal.amount = 0;
      events.emit('rover:signal', signal);
    }
    return false;
  }

  function updateBoost(dt: number, held: boolean, wanted: boolean): void {
    if (boostActive) {
      const reserve = kit >= 1 && !ctx.activities.current && !ctx.flight?.busy ? 1.35 : 1;
      boostEnergy = Math.max(0, boostEnergy - dt / (T.boost.duration * reserve));
      if (boostEnergy <= 0) boostSpent = true;
      if (!wanted || boostSpent) {
        boostWait = T.boost.regenDelay;
        setBoost(false);
      }
      return;
    }
    if (boostWait > 0) boostWait -= dt;
    else boostEnergy = Math.min(1, boostEnergy + (dt / T.boost.regen) * boostRefill);
    // An emptied reserve only re-arms once the button has been let go.
    if (!held) boostSpent = false;
    if (wanted && !boostSpent && boostEnergy >= T.boost.minStart) setBoost(true);
  }

  function hop(): void {
    const launch = Math.sqrt(2 * gravity * feel.hopApex);
    rv.x = 0;
    rv.y = body.mass() * (launch - clamp(linvel.y, -2.5, launch));
    rv.z = 0;
    body.applyImpulse(rv, true);
    hopCooldown = T.hop.cooldown;
    hopBuffer = 0;
    thrust = 1;
    whipXVel += 3;
    kickDust(12, 2.6, 0.11);
    events.emit('rover:hop');
  }

  /** The hop, afloat: the thrusters fire under water and the rover jumps like a dolphin. */
  function leap(): void {
    const launch = Math.sqrt(2 * gravity * S.leapApex);
    rv.x = 0;
    rv.y = body.mass() * (launch - clamp(linvel.y, -1.5, launch));
    rv.z = 0;
    body.applyImpulse(rv, true);
    body.applyTorqueImpulse(v1.copy(right).multiplyScalar(T.inertia.x * S.leapPitch), true);
    leapTime = 2.5;
    hopCooldown = S.leapCooldown;
    hopBuffer = 0;
    thrust = 1;
    whipXVel += 3;
    ctx.water.splash(pos.x, pos.z, 0.34);
    events.emit('rover:hop');
  }

  /**
   * Everything the water does to the chassis this step: buoyancy towards the float line, drag,
   * the paddles, the rudder and the spring that keeps the deck up. Only called while some part
   * of the rover is under the surface, so on dry land none of it exists.
   */
  function stepWater(dt: number, throttle: number, steer: number, waterBrake: boolean): void {
    const sunk = draught / FLOAT_DEPTH;
    const wet = Math.min(1, sunk);
    lift = Math.min(S.maxLift, Math.pow(sunk, S.liftCurve));
    hullWet = clamp01((draught - S.hullFrom) / (FLOAT_DEPTH - S.hullFrom));

    // The hull's heading on the water, whatever its pitch and roll.
    const h = currentHeading();
    const fx = -Math.sin(h);
    const fz = -Math.cos(h);
    const along = linvel.x * fx + linvel.z * fz;
    const side = linvel.x * -fz + linvel.z * fx;

    // Paddles: chase the speed asked for. Past it (a fast entry) they idle and the drag does the work.
    let push = 0;
    let top = 0;
    const paddling = !held && !waterBrake && Math.abs(throttle) > 0.02;
    if (paddling) {
      top = throttle > 0 ? (boostActive ? S.boostSpeed : S.topSpeed) * throttle : S.reverseSpeed * throttle;
      const want = (top - along) * S.response;
      const most = boostActive ? S.boostAccel : S.accel;
      push = throttle > 0 ? clamp(want, 0, most) : clamp(want, -most, 0);
    }
    // Drag works on all of the speed when coasting, and only on what exceeds the paddles' own
    // pace when they are driving, so full throttle settles exactly on the top speed.
    const surplus = paddling && along * top > 0 ? Math.sign(along) * Math.max(0, Math.abs(along) - Math.abs(top)) : along;
    const extra = (waterBrake ? S.brakeDrag : 0) + (held ? S.heldDrag : 0);
    const wadeDrag = S.wadeDrag * wet * (1 - hullWet);
    // The paddles are the wheels. On a shore they hand over to the tyres as the hull comes out of
    // the water; perched on something with no ground under the wheels, they still have to push.
    const bite = contacts >= 2 ? hullWet : Math.max(hullWet, clamp01(draught / S.hullFrom));
    let dAlong =
      push * bite * dt -
      ((S.drag + S.dragSquare * Math.abs(along)) * surplus + extra * along) * hullWet * dt -
      wadeDrag * along * dt;
    let dSide = -side * Math.min(1, ((S.sideDrag + extra) * hullWet + wadeDrag) * dt);
    if (!paddling && dAlong * along < 0 && Math.abs(dAlong) > Math.abs(along)) dAlong = -along;
    if (Math.abs(dSide) > Math.abs(side)) dSide = -side;

    // Paddling against something slim (a post, a moored buoy, the corner of a pier): the push
    // squares a flat bow up to it and the rudder then holds it there. Ease the hull off to one
    // side instead, away from where it touches (or the way the visitor steers), until it is past.
    // Something as wide as the bow is a wall, and is left to the visitor.
    let slip = 0;
    slipIdle += dt;
    if (paddling && hullWet > S.slipFrom && Math.abs(along) < S.slipBelow) {
      const way = throttle > 0 ? 1 : -1;
      if (pressAhead(fx * way, fz * way) && pressRight - pressLeft < S.slipWidest) {
        if (Math.abs(steer) > 0.3) slipSide = steer * way > 0 ? -1 : 1;
        else if (slipSide === 0 || slipIdle > S.slipKeep) slipSide = pressLeft + pressRight > 0 ? -1 : 1;
        slipIdle = 0;
        slip = slipSide;
        dSide += slip * S.slipAccel * hullWet * dt;
      }
    }

    const mass = body.mass();
    rv.x = (fx * dAlong - fz * dSide) * mass;
    rv.y = (gravity * lift - (S.heaveDrag + S.slamDrag * Math.abs(linvel.y)) * linvel.y * wet) * dt * mass;
    rv.z = (fz * dAlong + fx * dSide) * mass;
    body.applyImpulse(rv, true);

    // Rudder: the hull turns even at a standstill, and the sense flips when backing up, as on wheels.
    const backing = throttle < -0.05 || along < -0.6;
    rudderSense += ((backing ? -1 : 1) - rudderSense) * approach(5, dt);
    const pace = clamp01(Math.abs(along) / S.turnPace);
    // (Slipping past something, the bow swings the same way the hull goes.)
    const yawWanted = held ? 0 : steer * rudderSense * (S.turnRest + (S.turnCruise - S.turnRest) * pace) - slip * rudderSense * S.slipYaw;
    // (And the heading is held hard, or the push would simply swing the hull round whatever it is on.)
    const yawGrip = slip !== 0 ? S.slipGrip : S.yawResponse;
    v1.set(0, (yawWanted - angvel.y) * yawGrip * hullWet * T.inertia.y * dt, 0);
    body.applyTorqueImpulse(v1, true);

    // Deck up: lie on the swell as it passes, lift the bow a little at speed, and never stay capsized.
    const rock = S.rock * 0.5;
    // And it lies on whatever lifts the water (a wave) by that surface's true slope, which the ripple's rocking is not.
    const tipAlong = clamp((liftAt(pos.x + fx, pos.z + fz) - liftAt(pos.x - fx, pos.z - fz)) * 0.5, -1.2, 1.2);
    const tipAcross = clamp((liftAt(pos.x - fz, pos.z + fx) - liftAt(pos.x + fz, pos.z - fx)) * 0.5, -1.2, 1.2);
    const pitch = (swellAt(pos.x + fx, pos.z + fz) - swellAt(pos.x - fx, pos.z - fz)) * rock + tipAlong + along * S.trim * hullWet;
    const roll = (swellAt(pos.x - fz, pos.z + fx) - swellAt(pos.x + fz, pos.z - fx)) * rock + tipAcross;
    v2.set(-fx * pitch + fz * roll, 1, -fz * pitch - fx * roll).normalize();
    v1.crossVectors(up, v2);
    const sine = v1.length();
    const angle = Math.atan2(sine, up.dot(v2));
    // Flat on its back there is no axis to turn about: roll over the side.
    if (sine > 1e-3) v1.multiplyScalar(angle / sine);
    else if (angle > 1) v1.copy(fwd).multiplyScalar(angle);
    v1.multiplyScalar(S.rightSpring);
    v3.copy(angvel).addScaledVector(up, -angvel.dot(up));
    v1.addScaledVector(v3, -S.rightDamping);
    body.applyTorqueImpulse(v1.multiplyScalar(INERTIA_MEAN * wet * dt), true);
  }

  /** Track entering, leaving and floating; the splash on the way in. */
  function followWater(dt: number, level: number): void {
    if (draught > 0.12) {
      if (!wading) {
        wading = true;
        const flat = Math.hypot(linvel.x, linvel.z);
        const impact = Math.hypot(linvel.y, flat * S.splashForward);
        // (Coming down from a leap has its own splash, below.)
        if (impact > 1.1 && leapTime <= 0) {
          const strength = clamp01(impact / S.splashFull);
          const lead = flat > 0.5 ? 0.9 / flat : 0;
          ctx.water.splash(pos.x + linvel.x * lead, pos.z + linvel.z * lead, strength);
          ctx.cameraRig?.shake(strength * 0.45);
          whipXVel += impact * 0.6;
        }
      }
    } else if (draught < 0.02) {
      wading = false;
    }
    // Coming back down from a leap the wheels may never have left the water: splash on the way in.
    if (leapTime > 0) leapTime -= dt;
    if (leapTime > 0 && linvel.y < -0.6 && draught > 0.4) {
      leapTime = 0;
      ctx.water.splash(pos.x, pos.z, clamp01(0.12 - linvel.y / S.splashFull));
    }

    sinceAfloat = draught >= S.afloatOff ? 0 : sinceAfloat + dt;
    if (!swimming) {
      if (draught >= S.afloatOn) setSwimming(true);
    } else if (draught < S.afloatOff && (contacts >= 2 || level === -Infinity || sinceAfloat > S.afloatGrace)) {
      setSwimming(false);
      dripTime = 2.6;
    }
  }

  function land(impact: number): void {
    if (impact < 0.7) return;
    const force = clamp01(impact / 6);
    kickDust(8 + force * 18, 1.6 + force * 2.6, 0.1 + force * 0.07);
    whipXVel += impact * 0.9 * (Math.random() - 0.3);
    whipZVel += impact * 0.9 * (Math.random() - 0.5);
    events.emit('rover:land', { speed: impact });
  }

  /**
   * Sum what pushes the rover this step and apply it, before the vehicle is solved. On its
   * wheels the rover feels each push's `grounded` share. A push with a lever acts ahead of the
   * centre of mass, so the nose is drawn the way the push goes: downwind, or towards a pull.
   * What the pushes ask of the front wheels and of the whip is only noted here (`veerX`,
   * `veerZ`, `whipGain`): the next step's steering and the next frame's antenna read it.
   */
  function applyPushes(dt: number): void {
    push.set(0, 0, 0);
    pushAlong = 0;
    veerX = veerZ = 0;
    whipGain = 0;
    // The shelter is a one-step latch (RoverApi.setSheltered): read here, and forgotten.
    const shelter = sheltered;
    sheltered = false;
    laden = 1;
    if (held || pushes.length === 0) return;
    const here = ctx.worlds.current.id;
    const onWheels = contacts >= 2;
    let fx = 0;
    let fy = 0;
    let fz = 0;
    let lx = 0;
    let lz = 0;
    let pressed = 0;
    for (let i = pushes.length - 1; i >= 0; i--) {
      const one = pushes[i];
      if (one.world !== undefined && (shelter || one.world !== here)) continue;
      pushOut.x = pushOut.y = pushOut.z = 0;
      try {
        one.sample(pos, linvel, pushOut);
      } catch (err) {
        // One broken wind must not stop the rover's step (and with it the frame) for good.
        console.error('[zemanister] a rover push failed and was removed', err);
        pushes.splice(i, 1);
        continue;
      }
      if (!Number.isFinite(pushOut.x + pushOut.y + pushOut.z)) continue;
      if (one.laden === true && pushOut.y < 0) pressed -= pushOut.y;
      // What it asks of the front wheels and of the whip (a number that is none asks nothing).
      const steer = one.steer ?? 0;
      if (steer !== 0 && Number.isFinite(steer)) {
        veerX += pushOut.x * steer;
        veerZ += pushOut.z * steer;
      }
      const whip = one.whip ?? 0;
      if (whip > whipGain && Number.isFinite(whip)) whipGain = whip;
      push.x += pushOut.x;
      push.y += pushOut.y;
      push.z += pushOut.z;
      const share = onWheels ? clamp01(one.grounded ?? 1) : 1;
      fx += pushOut.x * share;
      fy += pushOut.y * share;
      fz += pushOut.z * share;
      const lever = one.lever ?? 0;
      lx += pushOut.x * share * lever;
      lz += pushOut.z * share * lever;
    }
    if (pressed > 0) laden = gravity / (gravity + pressed);
    const blown = push.length();
    if (blown > T.push.max) push.multiplyScalar(T.push.max / blown);
    const felt = Math.hypot(fx, fy, fz);
    if (felt === 0) return;
    if (felt > T.push.max) {
      const cap = T.push.max / felt;
      fx *= cap;
      fy *= cap;
      fz *= cap;
      lx *= cap;
      lz *= cap;
    }
    if (onWheels) {
      const n = groundNormal;
      const lift = fx * n.x + fy * n.y + fz * n.z;
      pushAlong = Math.hypot(fx - lift * n.x, fy - lift * n.y, fz - lift * n.z);
    }
    rv.x = fx * T.mass * dt;
    rv.y = fy * T.mass * dt;
    rv.z = fz * T.mass * dt;
    body.applyImpulse(rv, true);
    // A rover whose yaw is a kept spin (WeightlessSpec.spin) is on no vane: a lever would turn it towards the pull and damp the rate it is meant to keep.
    if ((lx !== 0 || lz !== 0) && !(weightless && drift.spin > 0)) {
      let torque = (fwd.z * lx - fwd.x * lz) * T.mass;
      // On the ground the tyres steady the swing. In the air nothing does: damp it there.
      if (contacts === 0) {
        const stiffness = (Math.hypot(lx, lz) * T.mass) / T.inertia.y;
        torque -= 2 * T.push.vaneDamping * Math.sqrt(stiffness) * angvel.y * T.inertia.y;
      }
      body.applyTorqueImpulse(v1.set(0, torque * dt, 0), true);
    }
  }

  /**
   * The lock the pushes that steer (`RoverPush.steer`) ask of the front wheels at `vFwd` m/s
   * along the nose, radians: the one on which the rover's path turns as fast as that of a body
   * rolling free under the sideways part of those pushes (yaw rate = pull across / speed).
   * A positive lock turns left, as the yaw assist reads it, so a pull to the rover's right
   * turns the wheels right, forwards and backwards alike: backing up, that swings the tail
   * towards the pull. The turn is reckoned as at no less than `steerFloor`, or a slow rover
   * would be asked for all the lock there is, and it fades out towards rest, where the parking
   * brake holds and the wheels stand straight. 0, exactly, when no push asks.
   */
  function veer(vFwd: number): number {
    if (veerX === 0 && veerZ === 0) return 0;
    const across = veerX * right.x + veerZ * right.z;
    const angle = -Math.atan((across * WHEELBASE) / Math.max(vFwd * vFwd, T.push.steerFloor ** 2));
    return clamp(angle, -T.push.steerMax, T.push.steerMax) * smoothstep(T.push.steerFrom, T.push.steerFull, Math.abs(vFwd));
  }

  /** What thick air and the steering thrusters do to a rover with no wheel on the ground. */
  function stepAir(dt: number, steer: number): void {
    if (sink > 0 && linvel.y < 0) {
      // Drag that grows with the square of the fall speed, so a fall settles on `sink`
      // exactly; whatever arrives faster is slowed to it and never past it.
      const fall = -linvel.y;
      const ratio = fall / sink;
      rv.x = 0;
      rv.y = Math.min(gravity * dt * ratio * ratio, Math.max(0, fall - sink) + gravity * dt) * T.mass;
      rv.z = 0;
      body.applyImpulse(rv, true);
    }
    if (airSteer > 0) {
      // The nose answers the wheel, and the path comes round to where the nose points.
      const want = held ? 0 : steer * airSteer * T.air.yawRate;
      v1.set(0, (want - angvel.y) * T.air.yawResponse * airSteer * T.inertia.y * dt, 0);
      body.applyTorqueImpulse(v1, true);
      const h = currentHeading();
      const fx = -Math.sin(h);
      const fz = -Math.cos(h);
      const side = linvel.x * -fz + linvel.z * fx;
      const shed = -side * Math.min(1, T.air.keel * airSteer * dt) * T.mass;
      rv.x = -fz * shed;
      rv.y = 0;
      rv.z = fx * shed;
      body.applyImpulse(rv, true);
    }
  }

  /* ------------------------------------------------------------------- weightless */

  /** No wheel touches anything: what the wheels report while nothing solves them. */
  function liftWheels(): void {
    contacts = 0;
    footed = 0;
    grounded = false;
    wheelContact.fill(0);
    wheelLength.fill(restLength);
    groundNormal.set(0, 1, 0);
  }

  /** One number of a `WeightlessSpec`: what was asked if that is a speed or a rate at all, the default otherwise. */
  const driftNumber = (asked: number | undefined, fallback: number): number =>
    asked !== undefined && Number.isFinite(asked) && asked >= 0 ? asked : fallback;

  /** See RoverApi.setWeightless. */
  function setWeightless(spec: WeightlessSpec | null): void {
    if (!spec) {
      endWeightless();
      return;
    }
    const W = T.weightless;
    drift.speed = driftNumber(spec.speed, W.speed);
    drift.reverse = driftNumber(spec.reverse, W.reverse);
    drift.climb = driftNumber(spec.climb, W.climb);
    drift.turn = driftNumber(spec.turn, W.turn);
    drift.response = driftNumber(spec.response, W.response);
    drift.spin = driftNumber(spec.spin, W.spin);
    if (weightless) return;
    weightless = true;
    // Nothing that reckons with ground or water goes on: not a righting move, not the boost,
    // not a swim, and none of the counts that end in a recall.
    recovering = false;
    setBoost(false);
    setSwimming(false);
    draught = 0;
    lift = 0;
    hullWet = 0;
    wading = false;
    leapTime = 0;
    hopBuffer = 0;
    airTime = 0;
    tiltedTime = 0;
    outsideTime = 0;
    buriedTime = 0;
    strandedTime = 0;
    wedgedAhead = wedgedBack = 0;
    carryDue = false;
    if (outside) {
      // Past the drivable radius when it was set: the fading signal is not left on the screen.
      outside = false;
      signalSent = -1;
      signal.amount = 0;
      events.emit('rover:signal', signal);
    }
    liftWheels();
    body.setGravityScale(0, true);
    body.setLinearDamping(0);
    body.setAngularDamping(0);
    // Level, facing as it faces, and locked so: from here on it only yaws, whatever it hits.
    // (All of this is legal on a body that is put away, and is there when it comes back.)
    readBody();
    body.setRotation(setYaw(q1, currentHeading()), true);
    rv.x = 0;
    rv.y = angvel.y;
    rv.z = 0;
    body.setAngvel(rv, true);
    body.setEnabledRotations(false, true, false, true);
    readBody();
    events.emit('rover:weightless', { active: true });
  }

  /** The world's weight is back on the chassis, and with it every rule of a rover that has ground under it. */
  function endWeightless(): void {
    if (!weightless) return;
    weightless = false;
    landingTime = 0;
    flightPower = 0;
    body.setEnabledRotations(true, true, true, true);
    body.setLinearDamping(LINEAR_DAMPING);
    body.setAngularDamping(ANGULAR_DAMPING);
    body.setGravityScale(gravityScale, true);
    // It was never in the air and never out of range: no landing, no late hop and no recall
    // is owed for the time it drifted.
    airTime = 0;
    sinceGround = 0;
    hopBuffer = 0;
    tiltedTime = 0;
    outsideTime = 0;
    buriedTime = 0;
    strandedTime = 0;
    wedgedAhead = wedgedBack = 0;
    events.emit('rover:weightless', { active: false });
  }

  /**
   * A fixed step of a weightless rover. The thrusters bring its velocity to what the controls
   * ask (along the nose, and straight up or down) and its yaw rate to what the steering asks,
   * each a share of the way per step, so letting go is a drift to rest and not a stop. (Where a
   * `spin` is set, `WeightlessSpec.spin`, the steering changes the yaw rate instead and the rate
   * is kept: only the brake or a hold takes it off.) Nothing else acts on the chassis but what
   * pushes it and what it runs into. The caller supplies the bounds. A floor beneath
   * it stops the tyres. Field hover also sees the terrain and water, and lands on request.
   */
  function stepWeightless(dt: number, hover: boolean): void {
    const landing = hover && ctx.expedition?.landing === true;
    const input = held || landing ? HELD_INPUT : ctx.input.state;
    const throttle = clamp(input.throttle, -1, 1);
    const steer = clamp(input.steer, -1, 1);
    handbrake = input.brake;
    const stopping = handbrake || held || landing;
    braking = stopping || throttle < -0.02;

    // Chassis-frame acceleration, for the body lean and the antenna, as on wheels.
    v1.subVectors(linvel, prevLinvel).divideScalar(dt);
    prevLinvel.copy(linvel);
    accel.x += (clamp(v1.dot(right), -25, 25) - accel.x) * 0.2;
    accel.z += (clamp(-v1.dot(fwd), -25, 25) - accel.z) * 0.2;

    // The front wheels follow the stick, though they steer nothing here: it is the nose that turns.
    const steerStep = T.steer.rate * dt;
    steerAngle += clamp(steer * T.steer.max * 0.5 - steerAngle, -steerStep, steerStep);

    applyPushes(dt);

    // The chassis is level, so the nose's direction is a direction on the plane already.
    const W = T.weightless;
    const along = stopping ? 0 : throttle >= 0 ? throttle * drift.speed : throttle * drift.reverse;
    const rise = stopping ? 0 : (input.hop ? 1 : 0) - (input.boost ? 1 : 0);
    const share = T.mass * approach(drift.response * (stopping ? W.stop : 1), dt);
    // Down ends on its wheels, not on its belly: over anything solid the sink rate is held to
    // what brings it to rest a hair above its ride height (see `clear` in the tuning), and a
    // rover that is lower than that is lifted to it.
    let climb = rise * drift.climb;
    let climbShare = share;
    let minLiftImpulse = -Infinity;
    let maxLiftImpulse = Infinity;
    floorRay.origin.x = pos.x;
    floorRay.origin.y = pos.y;
    floorRay.origin.z = pos.z;
    const settled = T.rideHeight + W.clear;
    const under = world.castRay(floorRay, landing ? 5 : settled + W.settleFrom, true, rayFilter, undefined, undefined, body);
    if (hover) {
      const terrain = ctx.terrain.heightAt(pos.x, pos.z);
      const liquid = ctx.water?.bodyAt(pos.x, pos.z);
      const water = liquid ? liquid.level + liftAt(pos.x, pos.z) + swellAt(pos.x, pos.z) : -Infinity;
      const ground = Math.max(terrain, under ? pos.y - under.timeOfImpact : -Infinity);
      const surface = Math.max(terrain, water);
      const ceiling = surface + 12;
      const floor = landing
        ? Math.max(ground + T.rideHeight, water + (liquid?.swimmable === false ? T.rideHeight : S.floatHeight))
        : Math.max(ground, water) + settled;
      // The wind impulse has already landed. Even a strong thermal cannot
      // push the next step through either limit while the jets are easing in.
      const now = body.linvel(v2);
      minLiftImpulse = T.mass * (Math.min(0, (floor - pos.y) / dt) - now.y);
      maxLiftImpulse = T.mass * (Math.max(0, (Math.max(ceiling, floor) - pos.y) / dt) - now.y);
      // The descent takes the wheel from the visitor and cancels the wind. Give
      // back gravity once settled, or after three seconds if caught on a ledge
      // that supports the corners but misses the probe through the centre.
      landingTime = landing ? landingTime + dt : 0;
      if (landing) {
        if (landingTime >= 3 || (pos.y <= floor + 0.065 && Math.abs(linvel.y) < 1 && linvel.lengthSq() < 2)) {
          body.setLinvel(ZERO, true);
          body.setAngvel(ZERO, true);
          endWeightless();
          return;
        }
        linvel.set(now.x, now.y, now.z);
        climb = -8;
      }
      // Close on both limits with the same damped response as a deck. A roof
      // higher than the local ceiling wins, so a rooftop never traps the rover.
      const least = (floor - pos.y) * W.settleRate;
      const most = (ceiling - pos.y) * W.settleRate;
      const target = clamp(Math.max(least, Math.min(climb, most)), -8, 6);
      if (target !== climb || landing) climbShare = T.mass * approach(W.settleResponse, dt);
      climb = target;
    } else if (under) {
      const least = (settled - under.timeOfImpact) * W.settleRate;
      if (climb < least) {
        climb = least;
        climbShare = T.mass * approach(W.settleResponse, dt);
      }
    }
    rv.x = (fwd.x * along - linvel.x) * share;
    rv.y = (climb - linvel.y) * climbShare;
    if (hover) rv.y = clamp(rv.y, minLiftImpulse, maxLiftImpulse);
    rv.z = (fwd.z * along - linvel.z) * share;
    if (hover && edgeFall(ctx.worlds.current) === null) {
      // At a shore, trim only the outward component. Keep the sideways motion
      // along the coast. Curved worlds instead carry the rover round as usual.
      const here = ctx.worlds.current;
      const x = pos.x - here.center[0];
      const z = pos.z - here.center[1];
      const radius = Math.hypot(x, z);
      if (radius > here.radius - 12) {
        const outward = ((v2.x + rv.x / T.mass) * x + (v2.z + rv.z / T.mass) * z) / radius;
        const cap = Math.max(-4, (here.radius - radius - 1) * 2);
        const trim = Math.max(0, outward - cap) * T.mass / radius;
        rv.x -= trim * x;
        rv.z -= trim * z;
      }
    }
    body.applyImpulse(rv, true);
    if (drift.spin > 0) {
      // A torque (WeightlessSpec.spin): the rate is kept. The steering never takes it past `turn`, and never reins in a rate it did not make.
      const asked = held ? 0 : steer * drift.spin * dt;
      const next = stopping
        ? angvel.y * (1 - approach(drift.response * W.stop, dt))
        : asked > 0
          ? Math.max(angvel.y, Math.min(drift.turn, angvel.y + asked))
          : asked < 0
            ? Math.min(angvel.y, Math.max(-drift.turn, angvel.y + asked))
            : angvel.y;
      v1.set(0, (next - angvel.y) * T.inertia.y, 0);
    } else {
      v1.set(0, ((held ? 0 : steer) * drift.turn - angvel.y) * W.yawResponse * T.inertia.y * dt, 0);
    }
    body.applyTorqueImpulse(v1, true);

    liftWheels();
    for (let i = 0; i < WHEEL_COUNT; i++) {
      wheelSlip[i] *= 0.8;
      wheelBite[i] = 1;
    }
    airTime = 0;
    hopBuffer = 0;
    if (hopCooldown > 0) hopCooldown -= dt;
    // The reserve refills and never fires: the boost control is the way down here.
    updateBoost(dt, false, false);
    // The rear jets give forward thrust in flight. A sink never lights the lift jets.
    flightPower = along > 0 ? throttle * 0.85 : 0;
    if (rise > 0 && climb > 0) thrust = Math.max(thrust, 0.85);
    else if (hover && rise === 0) thrust = Math.max(thrust, 0.36);
  }

  /* ------------------------------------------------------------------- fixed step */

  function fixedUpdate(dt: number): void {
    // Put away: the body is out of the simulation, and nothing may move, recall or right it.
    if (stowed) return;
    clock += dt;
    readBody();
    if (recovering) {
      // Carried by hand: nothing blows on it meanwhile. (A shelter set for this step is used up by it all the same, and nothing weighs on the drive.)
      push.set(0, 0, 0);
      pushAlong = 0;
      veerX = veerZ = 0;
      whipGain = 0;
      sheltered = false;
      laden = 1;
      stepRecovery(dt);
      return;
    }
    if (weightless) {
      const hover = ctx.expedition?.hovering === true && !ctx.flight?.busy && ctx.worlds.current.surface === 'field';
      if (hover && checkLimits(dt)) return;
      stepWeightless(dt, hover);
      if (hover && carryDue) carry(ctx.worlds.current);
      return;
    }
    if (checkLimits(dt)) return;

    const input = held ? HELD_INPUT : ctx.input.state;
    const throttle = clamp(input.throttle, -1, 1);
    const vFwd = linvel.dot(fwd);
    handbrake = input.brake;

    const level = surfaceLevel(pos.x, pos.z);
    draught = level === -Infinity ? 0 : level + swellAt(pos.x, pos.z) - (pos.y - T.rideHeight);
    if (draught > 0) {
      stepWater(dt, throttle, clamp(input.steer, -1, 1), handbrake);
    } else {
      draught = 0;
      lift = 0;
      hullWet = 0;
    }

    // Chassis-frame acceleration, for the body lean and the antenna.
    v1.subVectors(linvel, prevLinvel).divideScalar(dt);
    prevLinvel.copy(linvel);
    accel.x += (clamp(v1.dot(right), -25, 25) - accel.x) * 0.2;
    accel.z += (clamp(-v1.dot(fwd), -25, 25) - accel.z) * 0.2;

    // The field tyres' cleats bite more on loose or frozen ground. Ease them in
    // across the shoulder of a road and leave the world's own grip multiplier
    // intact. Runs and trips always get the unmodified drive, even after a hit.
    const field = !ctx.activities.current && !ctx.flight?.busy;
    if (kit >= 2 && field && grounded && !handbrake && !held && draught <= 0) {
      const surface = ctx.terrain.surfaceAt(pos.x, pos.z);
      const gain = surface === 'ice' ? 1.34 : surface === 'sand' ? 1.25 : surface === 'regolith' ? 1.14 : 1;
      tyreGain += (gain - tyreGain) * approach(9, dt);
    } else tyreGain = 1;
    // Steering: the lock shrinks with speed so the request never exceeds what the tyres can hold.
    const budget = feel.lateralAccel * (handbrake ? T.steer.handbrakeBoost : tyreGain);
    const lock = Math.min(T.steer.max, Math.atan((budget * WHEELBASE) / Math.max(vFwd * vFwd, 1)));
    // A push that steers (RoverPush.steer) turns the wheels of a coasting rover the way its
    // path would bend under it. (Last step's pushes: this step's are summed below. And only
    // on its wheels: in the air the tyres bend no path, and would only be seen to turn.)
    const veering = held || handbrake || !grounded || Math.abs(throttle) > 0.02 ? 0 : veer(vFwd);
    const steerTarget =
      veering === 0 ? clamp(input.steer, -1, 1) * lock : clamp(clamp(input.steer, -1, 1) * lock + veering, -lock, lock);
    const centring = Math.abs(steerTarget) < Math.abs(steerAngle) || steerTarget * steerAngle < 0;
    const steerStep = (centring ? T.steer.returnRate : T.steer.rate) * dt;
    steerAngle += clamp(steerTarget - steerAngle, -steerStep, steerStep);

    updateBoost(dt, input.boost, input.boost && throttle > 0.1 && !handbrake);

    // Longitudinal: `drive` is the acceleration asked of the engine, `brake` a deceleration.
    let drive = 0;
    let brake = 0;
    const coasting = Math.abs(throttle) <= 0.02;
    const top = boostActive ? boostSpeed : topSpeed;
    // On a heavy world the engine carries a share of the slope's pull on a climb, so the flat
    // still drives like the moon's rover while the ramps stay climbable.
    const climb = contacts >= 2 ? hillAssist * gravity : 0;
    if (coasting) {
      // Rolling resistance and the parking brake grow with the rover's weight, so the slopes
      // that hold it on the moon hold it on a heavier world too.
      brake = Math.abs(vFwd) < 0.6 ? T.drive.park * weight : held ? brakeRate : T.drive.coast * weight;
    } else if (throttle > 0) {
      if (vFwd < -0.8) brake = brakeRate * throttle;
      else if (vFwd > top) drive = -Math.min(T.drive.coast * 2, (vFwd - top) * T.drive.overspeed);
      else {
        drive =
          (boostActive ? feel.boostAccel : feel.accel) * (field ? engineHealth : 1) * throttle * clamp01((top - vFwd) / T.drive.fade) +
          climb * throttle * clamp(fwd.y, 0, T.drive.assistPitch);
      }
    } else if (vFwd > 0.8) {
      brake = brakeRate * -throttle;
    } else {
      drive =
        T.drive.reverseAccel * throttle * clamp01((T.drive.reverseSpeed + vFwd) / (T.drive.fade * 0.5)) +
        climb * throttle * clamp(-fwd.y, 0, T.drive.assistPitch);
    }
    // Tail lights: braking against the motion, backing up, or the handbrake. Not merely parked.
    braking = handbrake || held || throttle < -0.02 || (!coasting && brake > 0);

    // Tyres lose their bite on a face too steep to be terrain. Drive follows the axle that
    // leads: nose against a wall, the rears will not shove it up the face, yet reverse still
    // pulls the rover clear. Brakes go wheel by wheel, so nothing parks on a wall either.
    const leadBite =
      drive >= 0 ? Math.min(wheelBite[0], wheelBite[1]) : Math.min(wheelBite[2], wheelBite[3]);
    const mass = T.mass;
    // Under a push that is weight (RoverPush.laden) the engine labours: last step's, like every push the wheels read.
    const engineForce = ((drive * laden * mass) / WHEEL_COUNT) * leadBite;
    const brakeImpulse = (brake * mass * dt) / WHEEL_COUNT;
    for (let i = 0; i < WHEEL_COUNT; i++) {
      const front = WHEELS[i].front;
      const bite = wheelBite[i];
      if (handbrake && !front) {
        // Locked rear wheels with little grip: the tail swings out, the fronts keep pulling.
        vehicle.setWheelEngineForce(i, 0);
        vehicle.setWheelBrake(i, ((T.drive.handbrake * mass * dt) / 2) * bite);
        vehicle.setWheelFrictionSlip(i, feel.handbrakeSlip * gripScale);
        vehicle.setWheelSideFrictionStiffness(i, T.grip.handbrakeSide);
      } else {
        vehicle.setWheelEngineForce(i, handbrake ? engineForce * 1.4 : engineForce);
        vehicle.setWheelBrake(i, brakeImpulse * bite);
        vehicle.setWheelFrictionSlip(i, feel.slip * gripScale * tyreGain);
        vehicle.setWheelSideFrictionStiffness(i, T.grip.side);
      }
      if (front) vehicle.setWheelSteering(i, steerAngle);
    }
    applyPushes(dt);
    vehicle.updateVehicle(dt, rayFilter);

    // What the wheels found.
    contacts = 0;
    footed = 0;
    v3.set(0, 0, 0);
    const cosSteer = Math.cos(steerAngle);
    const sinSteer = Math.sin(steerAngle);
    for (let i = 0; i < WHEEL_COUNT; i++) {
      const wheel = WHEELS[i];
      const touching = vehicle.wheelIsInContact(i);
      wheelContact[i] = touching ? 1 : 0;
      wheelLength[i] = vehicle.wheelSuspensionLength(i) ?? restLength;
      if (!touching) {
        wheelSlip[i] *= 0.8;
        wheelBite[i] = 1;
        continue;
      }
      contacts++;
      const normal = vehicle.wheelContactNormal(i, rv);
      if (normal) {
        v3.set(v3.x + normal.x, v3.y + normal.y, v3.z + normal.z);
        wheelBite[i] = smoothstep(T.drive.slopeNone, T.drive.slopeFull, normal.y);
      }
      if (wheelBite[i] > 0) footed++;

      // Ground speed of this wheel, split along and across its rolling direction.
      v1.set(wheel.x, WHEEL_REST_Y, wheel.z).applyQuaternion(quat);
      v2.crossVectors(angvel, v1).add(linvel);
      const along = v2.dot(fwd);
      const across = v2.dot(right);
      const roll = wheel.front ? along * cosSteer - across * sinSteer : along;
      const slide = wheel.front ? across * cosSteer + along * sinSteer : across;
      const locked = handbrake && !wheel.front;
      let slip = clamp01((Math.abs(slide) - 1.3) / 4);
      if (locked) slip = Math.max(slip, clamp01(Math.abs(roll) / 6));
      wheelSlip[i] += (slip - wheelSlip[i]) * 0.3;
      wheelRoll[i] = locked ? 0 : roll;
    }
    if (contacts > 0 && v3.lengthSq() > 1e-6) groundNormal.copy(v3).normalize();
    else groundNormal.set(0, 1, 0);
    grounded = contacts >= 2;
    sinceGround = grounded ? 0 : sinceGround + dt;
    if (grounded) groundedAt = clock;
    if (contacts === 0 && hullWet <= 0 && (sink > 0 || airSteer > 0)) stepAir(dt, clamp(input.steer, -1, 1));
    if (recallSafe) noteSafe(dt);
    // Hung up on the edge of a deck, belly down and wheels over the drop: that is a fall
    // that cannot finish, and nothing the visitor does would move it. Either no wheel
    // touches anything, or not all four stand on ground and the belly is on the edge.
    // (Belly on an edge, the tip assist keeps it trembling: that one is given more room.)
    // The first holds on every world: a rover lying on a post or a roof with its wheels in
    // the air is as lost on open ground. There it must be lying on something, though: not
    // afloat, not kept still by an activity, and not riding a push that carries its weight
    // (a plume in low gravity holds a rover almost still for seconds).
    const pace = Math.max(linvel.lengthSq(), angvel.lengthSq());
    const hung =
      hullWet <= 0 &&
      up.y > T.recover.tiltedUp &&
      ((contacts === 0 &&
        pace < T.limits.strandedSpeed ** 2 &&
        (recallSafe || (!held && draught <= 0 && gravity - push.y > T.limits.strandedDrop))) ||
        (recallSafe && footed < WHEEL_COUNT && pace < T.limits.hungSpeed ** 2 && onEdge()));
    strandedTime = hung ? strandedTime + dt : 0;
    // Wedged at a deck's edge on something loose (a fallen kerb under the belly): at its ride
    // height or above it, a wheel or two still touching, so neither rule above sees it. What
    // tells it from a rover parked with a wheel over the edge is that it is asked to go, both
    // ways, and goes neither: only the time it is asked and stands still counts, and a metre
    // made in any direction clears it (by distance, not speed: a wedged rover lurches).
    if (recallSafe && !held) {
      const dx = pos.x - wedgedX;
      const dz = pos.z - wedgedZ;
      if (dx * dx + dz * dz > T.limits.wedgedRoom ** 2) {
        wedgedX = pos.x;
        wedgedZ = pos.z;
        wedgedAhead = wedgedBack = 0;
      } else if (
        footed < WHEEL_COUNT &&
        Math.abs(throttle) > T.limits.wedgedAsk &&
        linvel.lengthSq() < T.limits.strandedSpeed ** 2 &&
        hullWet <= 0 &&
        up.y > T.recover.tiltedUp &&
        besideVoid()
      ) {
        if (throttle > 0) wedgedAhead += dt;
        else wedgedBack += dt;
      }
    }
    if (
      strandedTime >= T.limits.stranded ||
      (wedgedAhead + wedgedBack >= T.limits.stranded && Math.min(wedgedAhead, wedgedBack) >= T.limits.wedgedEach)
    ) {
      recall('stranded');
      return;
    }

    // Parked on a slope: the wheel forces act before gravity is integrated, and never quite cancel
    // it, so the rover would creep downhill a few centimetres a second. Hold it like static
    // friction would: start the step with just enough uphill velocity that gravity, fed in over
    // the solver's sub-steps, moves it nowhere.
    // (A wind or a pull stronger than the parking brake is not held: the rover lets go.)
    if (
      coasting &&
      contacts >= 3 &&
      groundNormal.y > T.drive.slopeFull &&
      linvel.lengthSq() < 0.25 &&
      pushAlong <= T.drive.park * weight
    ) {
      const n = groundNormal;
      const now = body.linvel(rv);
      // What the springs (and, wading, the water) have just given it along the normal is kept.
      // Everything along the slope is replaced, so the pull to cancel is gravity's, whole.
      const rise = now.x * n.x + now.y * n.y + now.z * n.z;
      const substeps = Math.max(1, world.numSolverIterations);
      const pull = (gravity * dt * (substeps + 1)) / (2 * substeps);
      rv.x = rise * n.x - pull * n.y * n.x;
      rv.y = rise * n.y + pull * (1 - n.y * n.y);
      rv.z = rise * n.z - pull * n.y * n.z;
      body.setLinvel(rv, true);
    }

    // Landing: `linvel` was read before the suspension pushed back, so it is the impact velocity.
    // Touching the lake bed after a swim is not a landing.
    if (hullWet > 0) {
      airTime = 0;
    } else if (contacts === 0) {
      airTime += dt;
    } else {
      if (airTime > 0.14) land(Math.max(0, -linvel.y));
      airTime = 0;
    }
    followWater(dt, level);

    // Attitude: mild self-righting in the air, a firmer hand when about to roll over, and a cap
    // on how fast it may pitch or roll at all (ramming a steep face would otherwise loop it).
    // The spin about the rover's own vertical axis is left alone.
    v2.copy(angvel).addScaledVector(up, -angvel.dot(up));
    const tumble = v2.length();
    v1.set(0, 0, 0);
    if (contacts === 0 || (contacts < WHEEL_COUNT && up.y < T.attitude.tipFrom)) {
      const air = contacts === 0;
      v1.crossVectors(up, WORLD_UP).multiplyScalar(air ? T.attitude.airSpring : T.attitude.tipSpring);
      v1.addScaledVector(v2, air ? -T.attitude.airDamping : -T.attitude.tipDamping);
    }
    if (tumble > T.attitude.maxTumble) {
      v1.addScaledVector(v2, (-(tumble - T.attitude.maxTumble) / tumble) * T.attitude.tumbleDamping);
    }
    if (v1.lengthSq() > 0) body.applyTorqueImpulse(v1.multiplyScalar(INERTIA_MEAN * dt), true);

    // Yaw assist. With the handbrake on the tail may swing out, but never into an uncatchable
    // spin; off it, the rover is nudged back towards the turn the front wheels ask for.
    if (grounded) {
      const yawRate = angvel.dot(up);
      let correction = 0;
      if (handbrake) {
        const excess = Math.abs(yawRate) - T.steer.maxYawRate;
        if (excess > 0) correction = -Math.sign(yawRate) * excess * T.steer.yawDamping;
      } else {
        correction = ((vFwd * Math.tan(steerAngle)) / WHEELBASE - yawRate) * T.steer.yawAssist;
      }
      if (correction !== 0) {
        v1.copy(up).multiplyScalar(correction * T.inertia.y * dt);
        body.applyTorqueImpulse(v1, true);
      }
    }

    if (hopCooldown > 0) hopCooldown -= dt;
    if (hopBuffer > 0) {
      hopBuffer -= dt;
      if (hopCooldown <= 0 && up.y > 0.55) {
        if (swimming || (draught > S.hullFrom && contacts < 2)) leap();
        else if (sinceGround <= T.hop.coyote) hop();
      }
    }

    // On its side or roof and going nowhere: stand back up.
    const still = linvel.lengthSq() < T.recover.stillSpeed ** 2 && angvel.lengthSq() < T.recover.stillSpin ** 2;
    if (up.y < T.recover.tiltedUp && still) {
      tiltedTime += dt;
      if (tiltedTime >= T.recover.delay) rightInPlace();
    } else {
      tiltedTime = 0;
    }

    // Round the world: last, with everything this step asks of the chassis worked out where
    // it stands. (Not while it is being stood back up: that is a move between two places
    // here, and the step after it carries the rover.)
    if (carryDue && !recovering) carry(ctx.worlds.current);
  }

  /* ---------------------------------------------------------------------- visuals */

  function animateRunningGear(dt: number): void {
    const settle = approach(28, dt);
    const throttle = held ? 0 : ctx.input.state.throttle;
    const paddling = hullWet > 0.3;
    for (let i = 0; i < WHEEL_COUNT; i++) {
      visualLength[i] += (wheelLength[i] - visualLength[i]) * settle;
      // On the ground a wheel turns with the road; in the air it spins on and follows the throttle;
      // afloat it is a paddle, churning with the throttle and dragged round by the water otherwise.
      let target = wheelRoll[i] / T.wheel.radius;
      let rate = 30;
      if (!wheelContact[i]) {
        if (paddling) {
          target = throttle * (boostActive ? 30 : 20) + (speed / T.wheel.radius) * 0.35;
          rate = 7;
        } else {
          target = spinRate[i] + (throttle * 26 - spinRate[i]) * approach(1.2, dt);
          rate = 60;
        }
      }
      spinRate[i] += (target - spinRate[i]) * approach(rate, dt);
      wheelSpin[i] = (wheelSpin[i] + spinRate[i] * dt) % (Math.PI * 2);
      rig.poseWheel(i, SUSPENSION_TOP_Y - visualLength[i], WHEELS[i].front ? steerAngle : 0, wheelSpin[i]);
    }
    rig.commitWheels();
  }

  function animateBody(dt: number, elapsed: number): void {
    const calm = ctx.reducedMotion;
    const step = Math.min(dt, 1 / 30);

    // Sprung body: squat under power, dive under brakes, roll out of corners.
    const targetX = calm ? 0 : clamp(-accel.z * 0.0065, -0.07, 0.07);
    // On wheels the body rolls out of a corner; afloat the hull banks into it, like a boat.
    const bank = clamp(accel.x * 0.0075, -0.075, 0.075) * (1 - hullWet) - clamp(accel.x * 0.016, -0.13, 0.13) * hullWet;
    const targetZ = calm ? 0 : bank;
    leanXVel += ((targetX - leanX) * 90 - leanXVel * 11) * step;
    leanZVel += ((targetZ - leanZ) * 90 - leanZVel * 11) * step;
    leanX += leanXVel * step;
    leanZ += leanZVel * step;
    rig.body.rotation.set(leanX, 0, leanZ);
    sway.pitch = leanX;
    sway.roll = leanZ;

    // Head: look at whatever is in focus, otherwise into the turn; scan around when parked.
    const focus = ctx.interactions.focused;
    let yaw = (steerAngle / T.steer.max) * 0.62;
    let pitch = clamp(accel.z * 0.004, -0.08, 0.08);
    const parked = Math.abs(speed) < 0.4 && Math.abs(ctx.input.state.throttle) < 0.05;
    idleTime = parked ? idleTime + dt : 0;
    if (focus) {
      const dx = focus.position.x - position.x;
      const dz = focus.position.z - position.z;
      if (dx * dx + dz * dz > 1.5) {
        yaw = clamp(wrapAngle(Math.atan2(-dx, -dz) - heading), -1.9, 1.9);
        pitch = 0.06;
      }
    } else if (idleTime > 2.5 && !calm) {
      const t = idleTime - 2.5;
      yaw = Math.sin(t * 0.55) * 0.75 * smoothstep(0, 1.5, t);
      pitch = Math.sin(t * 0.9 + 1) * 0.07;
    }
    if (!gazeHeld) {
      const turn = approach(focus ? 5 : 7, dt);
      headYaw += (yaw - headYaw) * turn;
      headPitch += (pitch - headPitch) * turn;
    }
    rig.head.rotation.y = headYaw;
    rig.head.rotation.x = headPitch;

    blinkIn -= dt;
    if (blinkIn <= 0) {
      blinkIn = 2.2 + Math.random() * 3.8;
      blink = 0.16;
    }
    if (blink > 0) blink -= dt;
    // Squeeze shut and reopen over the 0.16 s of a blink.
    rig.eyes.scale.y = blink > 0 ? 0.12 + 0.88 * Math.abs(blink / 0.08 - 1) : 1;

    // Whip antenna: a damped spring dragged about by the chassis. Where a push asks
    // (RoverPush.whip) the spring's rest is not upright: the whip hangs towards the sum of the
    // pushes, for as long as the rover stands on its wheels or floats. (In the air it falls
    // with whatever pushes it and hangs to nothing; weightless it is left as it was.) A turn
    // about x tips the top astern and one about z tips it to the left: the top goes the way
    // the push goes.
    const wobble = calm ? 0.4 : 1;
    const hang = grounded || swimming ? whipGain : 0;
    const restX = hang === 0 ? 0 : clamp(-hang * (push.x * fwd.x + push.z * fwd.z), -T.push.whipMax, T.push.whipMax);
    const restZ = hang === 0 ? 0 : clamp(-hang * (push.x * right.x + push.z * right.z), -T.push.whipMax, T.push.whipMax);
    whipXVel += (-accel.z * 0.42 * wobble - (whipX - restX) * 130 - whipXVel * 3.2) * step;
    whipZVel += (accel.x * 0.42 * wobble - (whipZ - restZ) * 130 - whipZVel * 3.2) * step;
    whipX = clamp(whipX + whipXVel * step, -1, 1);
    whipZ = clamp(whipZ + whipZVel * step, -1, 1);
    for (let i = 0; i < rig.antenna.length; i++) {
      rig.antenna[i].rotation.x = whipX * WHIP_SHARE[i];
      rig.antenna[i].rotation.z = whipZ * WHIP_SHARE[i];
    }
    // What the stamps earned (vehicle/outfit.ts): the pennant streams from the whip's top joint, the lights circle its beacon.
    rig.outfit.update(step, velocity, push, quaternion, weightless, calm);

    // Lights and flames.
    tailLevel += ((braking ? 2.8 : 0.55) - tailLevel) * approach(18, dt);
    rig.tailLight.color.copy(tailColor).multiplyScalar(tailLevel * rig.outfit.tailGain);

    // No flame burns under water: afloat the nozzles are awash, and the boost throws a jet of
    // water instead (see emitEffects).
    const alight = 1 - smoothstep(S.awashFrom, S.awashFull, hullWet);
    thrust = Math.max(0, thrust - dt * 2.6);
    boostGlow += ((boostActive ? 1 : 0) - boostGlow) * approach(boostActive ? 14 : 7, dt);
    const seconds = calm ? 0 : elapsed;
    const detail = ctx.quality.settings.detail;
    rig.thrusterFlare.fire(thrust * alight, seconds, detail);
    rig.boostFlare.fire(Math.max(boostGlow, flightPower) * alight, seconds, detail);
  }

  function emitEffects(dt: number): void {
    const terrain = ctx.terrain;
    const detail = ctx.quality.settings.detail * (ctx.reducedMotion ? 0.5 : 1);
    const pace = Math.abs(speed);
    const spacing = Math.max(0.3, pace * 0.07);

    for (let i = 0; i < WHEEL_COUNT; i++) {
      const wheel = WHEELS[i];
      // Bottom of the tyre as drawn this frame (interpolated chassis, smoothed suspension).
      v1.set(wheel.x, SUSPENSION_TOP_Y - visualLength[i] - T.wheel.radius, wheel.z)
        .applyQuaternion(quaternion)
        .add(position);
      const floor = terrain.heightAt(v1.x, v1.z);
      const footing = footingAt(v1.x, v1.z);
      const slip = wheelSlip[i];
      // What the ground gives depends on its kind (see FOOTING), though a sliding tyre marks
      // whatever takes a print at all. Ramps, roofs and anything else that is not terrain stay
      // clean, and so does a wheel over a void.
      const surfaceY = surfaceLevel(v1.x, v1.z);
      if (surfaceY > v1.y) {
        // A wheel in the water lays no track and raises no dust; turning in the surface, it throws spray.
        effects.liftTrack(i);
        dustDebt[i] = 0;
        if (!recovering && surfaceY < v1.y + T.wheel.radius * 2.4) {
          const churn = Math.abs(spinRate[i]) * T.wheel.radius * 0.5 + pace * 0.6;
          if (churn > 1) effects.paddleSpray(dt, i, v1.x, surfaceY, v1.z, forward, churn, detail);
        }
        continue;
      }
      if (wheelContact[i] === 0 || recovering || Math.abs(v1.y - floor) > 0.3) {
        effects.liftTrack(i);
        dustDebt[i] = 0;
        continue;
      }
      if (footing.print > 0) {
        const loose = footing.print;
        // Wet tyres print darker for the first few metres out of the water.
        const print = Math.min(1.25, loose * 0.72 + slip * 0.7 + Math.max(0, dripTime) * 0.2);

        v2.set(wheel.front ? Math.cos(steerAngle) : 1, 0, wheel.front ? -Math.sin(steerAngle) : 0).applyQuaternion(quaternion);
        v3.set(0, 1, 0).applyQuaternion(quaternion).multiplyScalar(TRACK_LIFT);
        effects.track(
          i,
          v1.x - v2.x * TREAD_HALF + v3.x,
          v1.y - v2.y * TREAD_HALF + v3.y,
          v1.z - v2.z * TREAD_HALF + v3.z,
          v1.x + v2.x * TREAD_HALF + v3.x,
          v1.y + v2.y * TREAD_HALF + v3.y,
          v1.z + v2.z * TREAD_HALF + v3.z,
          print,
          spacing,
        );
      } else {
        effects.liftTrack(i);
      }

      // Dust. Rolling dust comes off the rear wheels only (the fronts' would be hidden behind it)
      // and is laid by distance, so the plume stays unbroken at any speed; sliding wheels all smoke.
      if (footing.dust <= 0) {
        dustDebt[i] = 0;
        continue;
      }
      const loose = footing.dust;
      const rolling = wheel.front ? 0 : clamp01((pace - 2) / 5) * pace * (boostActive ? 1.9 : 1.25);
      const rate = detail * (loose * rolling + (0.4 + 0.6 * loose) * slip * 22);
      dustDebt[i] = Math.min(4, dustDebt[i] + rate * dt);
      while (dustDebt[i] >= 1) {
        dustDebt[i] -= 1;
        const carry = 0.12 + Math.random() * 0.26;
        const spread = 0.7 + slip * 2.2;
        effects.dust(
          v1.x + (Math.random() - 0.5) * 0.34,
          v1.y + 0.06,
          v1.z + (Math.random() - 0.5) * 0.34,
          velocity.x * carry + (Math.random() - 0.5) * spread,
          0.35 + Math.random() * 0.9 + slip * 0.5,
          velocity.z * carry + (Math.random() - 0.5) * spread,
          (0.11 + Math.random() * 0.09 + slip * 0.07 + (boostActive ? 0.04 : 0)) * footing.size,
          1.3 + Math.random() * 1.2,
          floor,
        );
      }
    }

    // Boost trail from both rear nozzles; awash, they leave no streak of light.
    const awash = hullWet > S.awashFrom;
    v2.set(trailRadius, 0, 0).applyQuaternion(rig.body.quaternion).applyQuaternion(quaternion);
    for (let i = 0; i < rig.boosters.length; i++) {
      if (boostGlow < 0.25 || ctx.reducedMotion || awash) {
        effects.endBoostTrail(i);
        continue;
      }
      const nozzle = rig.boosters[i];
      v1.set(nozzle[0], nozzle[1], nozzle[2] + 0.25).applyQuaternion(rig.body.quaternion).applyQuaternion(quaternion).add(position);
      effects.boostTrail(i, v1.x - v2.x, v1.y - v2.y, v1.z - v2.z, v1.x + v2.x, v1.y + v2.y, v1.z + v2.z, boostGlow);
    }

    const ground = terrain.heightAt(position.x, position.z);
    const surfaceY = surfaceLevel(position.x, position.z);
    if (surfaceY > ground) {
      // Over water the soft shadow lies on the surface, and the hull trails a wake.
      effects.contactShadow(position.x, surfaceY, position.z, heading, WORLD_UP, position.y - S.floatHeight - surfaceY);
      v2.set(1, 0, 0).applyQuaternion(quaternion);
      effects.wake(dt, position, forward, v2, surfaceY, Math.hypot(velocity.x, velocity.z), hullWet);
      if (awash && boostGlow > 0.25) {
        const stern = rig.boosters[0][2];
        effects.jet(dt, position.x - forward.x * stern, surfaceY, position.z - forward.z * stern, forward, boostGlow * detail);
      }
    } else {
      terrain.normalAt(position.x, position.z, terrainNormal);
      effects.contactShadow(position.x, ground, position.z, heading, terrainNormal, position.y - T.rideHeight - ground);
      effects.endWake();
    }

    // Just out of the water: it runs off the hull for a moment.
    if (dripTime > 0) {
      dripTime -= dt;
      if (hullWet <= 0) effects.drip(dt, position, quaternion, velocity, Math.max(ground, surfaceY), detail * (dripTime / 2.6));
    }
  }

  function update(dt: number, elapsed: number): void {
    // Put away, nothing is drawn or laid; a teleport meanwhile keeps position and heading current.
    if (stowed) return;
    forward.set(0, 0, -1).applyQuaternion(quaternion);
    if (Math.abs(forward.y) < 0.98) heading = Math.atan2(-forward.x, -forward.z);
    const lv = body.linvel(rv);
    velocity.set(lv.x, lv.y, lv.z);
    speed = velocity.dot(forward);

    animateRunningGear(dt);
    animateBody(dt, elapsed);
    armour.step(dt);
    effects.begin(elapsed);
    emitEffects(dt);
    effects.update(dt);
  }

  /* ------------------------------------------------------------------------ wiring */

  /**
   * The springs are tuned against the current world's gravity. Free length compensates
   * for the changed sag (weight / stiffness), so all three tunes settle at the same
   * height over the wheels. Critical damping scales with the square root of stiffness.
   */
  function fitSuspension(): void {
    const rates = suspensionFor(gravity);
    const ratio = SPRINGS[tune];
    const damping = Math.sqrt(ratio);
    restLength = T.suspension.restLength + SUSPENSION_SAG * (1 / ratio - 1);
    for (let i = 0; i < WHEEL_COUNT; i++) {
      vehicle.setWheelSuspensionRestLength(i, restLength);
      vehicle.setWheelSuspensionStiffness(i, rates.stiffness * ratio);
      vehicle.setWheelSuspensionCompression(i, rates.compression * damping);
      vehicle.setWheelSuspensionRelaxation(i, rates.relaxation * damping);
      vehicle.setWheelMaxSuspensionForce(i, rates.maxForce);
    }
  }

  /**
   * Take on a world's weight. The physics world's own gravity never changes (it is the moon's):
   * the chassis carries a gravity scale instead, and everything here that reckons with gravity
   * (the springs, so the ride height stays; the hop; the slope hold; buoyancy; the dust) follows.
   */
  function applyWorld(def: WorldDef, carried = false): void {
    // No world is entered weightless: whoever wants it on the new one sets it again. But a
    // rover that was carried there in a ship, or flew there, keeps its float: it was not placed.
    if (!carried) endWeightless();
    gravity = Math.abs(def.gravity);
    weight = gravity / GRAVITY;
    feel = def.feel;
    topSpeed = feel.topSpeed ?? T.drive.topSpeed;
    boostSpeed = feel.boostSpeed ?? T.drive.boostSpeed;
    brakeRate = feel.brake ?? T.drive.brake;
    hillAssist = clamp01(feel.hillAssist ?? 0);
    sink = Math.max(0, feel.sink ?? 0);
    airSteer = clamp01(feel.airSteer ?? 0);
    boostRefill = Math.max(0, feel.boostRefill ?? 1);
    fallY = def.fallY;
    recallSafe = def.recall === 'last-safe';
    decks = def.surface === 'platforms';
    deckDepth = def.surface === 'platforms' ? def.thickness : 0;
    // The grip a world's own code asked for stays on that world.
    gripScale = 1;
    forgetSafe();
    gravityScale = def.gravity / CONFIG.physics.gravity;
    // (Still afloat, it carries none: the new world's scale is what `endWeightless` gives back.)
    if (!weightless) body.setGravityScale(gravityScale, true);
    fitSuspension();
    for (let i = 0; i < WHEEL_COUNT; i++) vehicle.setWheelFrictionSlip(i, feel.slip);
    effects.setWorld(def);
  }

  function setStowed(value: boolean): void {
    if (stowed === value) return;
    stowed = value;
    if (value) {
      setBoost(false);
      recovering = false;
      hopBuffer = 0;
      tiltedTime = 0;
      outsideTime = 0;
      buriedTime = 0;
      if (outside) {
        outside = false;
        signalSent = -1;
        signal.amount = 0;
        events.emit('rover:signal', signal);
      }
      push.set(0, 0, 0);
      pushAlong = 0;
      veerX = veerZ = 0;
      whipGain = 0;
      // At rest, so the engine note and anything else that reads the speed falls silent.
      body.setLinvel(ZERO, false);
      body.setAngvel(ZERO, false);
      body.setEnabled(false);
      prevLinvel.set(0, 0, 0);
      accel.set(0, 0, 0);
      velocity.set(0, 0, 0);
      speed = 0;
      flightPower = thrust = boostGlow = 0;
      group.visible = false;
      armour.clear();
      effects.setHidden(true);
      return;
    }
    body.setEnabled(true);
    // Back exactly where it stands (where it was last teleported), at rest, with no smear
    // from wherever it was put away.
    readBody();
    setPose(v1.copy(pos), q1.copy(quat));
    airTime = 0;
    sinceGround = 0;
    group.visible = true;
    effects.setHidden(false);
  }

  const unsubscribe = [
    events.on('action:hop', () => {
      // (Weightless there is nothing to hop from: the control is held to rise instead.)
      if (!held && !stowed && !weightless) hopBuffer = T.hop.buffer;
    }),
    events.on('action:reset', () => {
      if (recovering || stowed) return;
      // (A weightless rover is level and has nothing to be stood on: it goes home.)
      if (!weightless && up.y < T.recover.uprightUp) rightInPlace();
      else respawn('reset');
    }),
    events.on('world:change', ({ to, carried }) => applyWorld(worldById(to), carried === true)),
  ];

  applyWorld(ctx.worlds.current);
  place(spawn.x, spawn.z, spawn.heading);

  return {
    group,
    body,
    armour,
    setExpedition(level, integrity) {
      kit = Number.isFinite(level) ? clamp(Math.trunc(level), 0, 3) : 0;
      // Even a badly dented rover can still drive back or reverse out of a trap.
      engineHealth = Number.isFinite(integrity) ? 0.7 + 0.3 * clamp01(integrity / 100) : 1;
      armour.damage(Number.isFinite(integrity) ? clamp(integrity, 0, 100) : 100);
    },
    setGarage(setup) {
      if (tune !== setup.suspension) {
        tune = setup.suspension;
        fitSuspension();
      }
      rig.customise(setup);
      effects.setExhaust(EXHAUST[setup.exhaust].colour);
      trailRadius = EXHAUST[setup.exhaust].radius;
    },
    get springRate() {
      return vehicle.wheelSuspensionStiffness(0) ?? 0;
    },
    position,
    quaternion,
    velocity,
    forward,
    get heading() {
      return heading;
    },
    get speed() {
      return speed;
    },
    get grounded() {
      return grounded;
    },
    get boostEnergy() {
      return boostEnergy;
    },
    get swimming() {
      return swimming;
    },
    teleport(x, z, h = 0, surfaceY) {
      // Refused before anything moves: a world that is not loaded has no ground to stand on.
      // (A core that cannot tell yet is taken to have every world built, as it used to.)
      const there = ctx.worlds.at(x, z);
      const worlds = ctx.worlds as Partial<Pick<typeof ctx.worlds, 'loaded'>>;
      if (typeof worlds.loaded === 'function' && !worlds.loaded(there.id)) {
        console.error(`[zemanister] rover.teleport refused: ${there.name} is not loaded (await ctx.worlds.load('${there.id}') first)`);
        return;
      }
      if ((surfaceY === undefined || !Number.isFinite(surfaceY)) && ctx.terrain.heightAt(x, z) <= VOID_BELOW) {
        // A void, a ring's gap: onto whatever solid thing lies under the point, and failing
        // that to that world's home.
        v1.set(x, SEARCH_FROM, z);
        const hit = physics.castRay(v1, DOWN, SEARCH_FROM - there.fallY, body);
        if (hit) {
          place(x, z, h, hit.point.y);
        } else {
          const home = zoneById(there.home).spawn;
          place(home.x, home.z, home.heading);
        }
      } else {
        place(x, z, h, surfaceY);
      }
      events.emit('rover:teleport');
    },
    respawn: () => respawn(),
    recall: () => recall('fall'),
    refillBoost(amount = 1) {
      boostEnergy = Math.min(1, boostEnergy + Math.max(0, amount));
      // A refill re-arms a reserve that ran dry, so boost still held at a refill gate comes back.
      boostSpent = false;
    },
    setHeld(value, owner) {
      if (owner === 'expedition') parkedForExpedition = value;
      else heldForRun = value;
      held = heldForRun || parkedForExpedition;
      // A hop pressed just before the hold must not fire during it.
      if (held) hopBuffer = 0;
    },
    get held() {
      return held;
    },
    setStowed,
    get stowed() {
      return stowed;
    },
    footprint: FOOTPRINT,
    addPush(one) {
      if (!pushes.includes(one)) pushes.push(one);
      return {
        remove() {
          const at = pushes.indexOf(one);
          if (at >= 0) pushes.splice(at, 1);
        },
      };
    },
    push,
    setGrip(scale) {
      gripScale = Number.isFinite(scale) ? clamp(scale, T.grip.scaleMin, T.grip.scaleMax) : 1;
    },
    setWeightless,
    get weightless() {
      return weightless;
    },
    shift: shiftBy,
    setSheltered(on) {
      sheltered = on === true;
    },
    get sheltered() {
      return sheltered;
    },
    clearTracks() {
      // (Put away, it is hidden and has nothing laid already.)
      if (stowed) return;
      // Hiding forgets everything laid and thrown (ending the runs alone would leave it to fade where it hangs); shown again at once, it starts clean.
      effects.setHidden(true);
      effects.setHidden(false);
    },
    setGaze(gaze) {
      gazeHeld = gaze !== null;
      if (!gaze || !Number.isFinite(gaze.yaw + gaze.pitch)) return;
      // At once, not on the next `animateBody`: photo mode stops that, and the head is in its picture.
      headYaw = wrapAngle(gaze.yaw);
      headPitch = clamp(gaze.pitch, -1.2, 1.4);
      rig.head.rotation.y = headYaw;
      rig.head.rotation.x = headPitch;
    },
    sway,
    makeGhost(color = PALETTE.glass) {
      // Every ghost draws the same merged copy of the rig; it is built when the first one is asked for.
      ghostGeometry ??= buildGhostGeometry();
      return createGhost(ghostGeometry, color);
    },
    wear(next, opts) {
      rig.outfit.wear(next, opts?.cut === true || ctx.reducedMotion || ctx.state.paused || stowed);
    },
    get outfit() {
      return rig.outfit.state;
    },
    fixedUpdate,
    update,
    dispose() {
      for (const off of unsubscribe) off();
      pushes.length = 0;
      world.removeVehicleController(vehicle);
      physics.remove(handle);
      effects.dispose();
      armour.dispose();
      rig.dispose();
      ghostGeometry?.dispose();
      ghostGeometry = null;
    },
  };
}
