/**
 * The rover: a Rapier dynamic chassis on a ray-cast vehicle controller, plus the visual rig
 * and the effects it drives. Physics decisions are made in `fixedUpdate`; `update` only reads
 * the simulation and animates.
 *
 * In water (see `ctx.water`) the same chassis floats: buoyancy takes the weight off the wheels
 * as the ground falls away, and paddles and a rudder take over from the tyres. The two overlap
 * on a shore, which is what makes driving in and out seamless.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG, PALETTE, ZONES, worldById, zoneById, type WorldDef, type ZoneDef } from '../config';
import type { ControlState, GameContext, RoverSystem } from '../types';
import { swellAt } from '../world/water';
import { RoverEffects } from './effects';
import { buildGhostGeometry, buildRoverRig, createGhost } from './mesh';
import {
  FOOTPRINT,
  GRAVITY,
  HULL_HALF_LENGTH,
  HULL_HALF_WIDTH,
  SUSPENSION_TOP_Y,
  TUNING as T,
  WHEELS,
  WHEEL_COUNT,
  WHEEL_REST_Y,
  WORLD_FEEL,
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
const HELD_INPUT: Readonly<ControlState> = { throttle: 0, steer: 0, brake: false, boost: false };

export function createRover(ctx: GameContext): RoverSystem {
  const { rapier, physics, events } = ctx;
  const world = physics.world;

  const rig = buildRoverRig();
  const group = rig.root;
  ctx.scene.add(group);
  const effects = new RoverEffects(ctx);

  /* ------------------------------------------------------------------ physics body */

  const spawn = ZONES[0].spawn;
  const body = world.createRigidBody(
    rapier.RigidBodyDesc.dynamic()
      .setTranslation(spawn.x, ctx.terrain.heightAt(spawn.x, spawn.z) + T.rideHeight, spawn.z)
      .setRotation(setYaw(new THREE.Quaternion(), spawn.heading))
      .setLinearDamping(0.02)
      .setAngularDamping(0.4)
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
   * how the rover handles there. See `applyWorld`.
   */
  let gravity = GRAVITY;
  let weight = 1;
  let feel = WORLD_FEEL.moon;

  let steerAngle = 0;
  let contacts = 0;
  let grounded = true;
  let airTime = 0;
  let sinceGround = 0;
  let hopBuffer = 0;
  let hopCooldown = 0;
  let boostEnergy = 1;
  /** See RoverApi.setHeld. */
  let held = false;
  /** See RoverApi.setStowed: the body is out of the simulation and nothing of the rover is drawn. */
  let stowed = false;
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
  let signalSent = -1;
  let signalClock = 0;
  const signal = { amount: 0 };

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
  let boostGlow = 0;
  let tailLevel = 0.5;
  let headYaw = 0;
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
    // On the ground (or the solid surface the caller names), or afloat where the water is deep
    // enough to carry the hull.
    const ground = ctx.terrain.heightAt(x, z);
    const onDeck = surfaceY !== undefined && Number.isFinite(surfaceY) && surfaceY > ground;
    let standing = (onDeck ? surfaceY : ground) + T.rideHeight;
    const floating = waterLevel(x, z) + S.floatHeight;
    setYaw(q1, h);
    // On open ground the rover stands on the slope as it finds it; a deck is level, and so is the water.
    if (!onDeck && floating <= standing) standing = standOn(x, z, h, ground, q1);
    v1.set(x, Math.max(standing, floating), z);
    setPose(v1, q1);
    setBoost(false);
    recovering = false;
    steerAngle = 0;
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
    // Standing on another world now: say so. This is how worlds change, whoever moved the rover
    // (a flight, fast travel, a test); the handling follows through 'world:change' below.
    const there = ctx.worlds.at(x, z);
    if (there !== ctx.worlds.current) ctx.worlds.enter(there.id);
  }

  /** Ring of dust under the rover, if it is standing on (or just above) open ground. */
  function kickDust(count: number, speed: number, size: number): void {
    const floor = ctx.terrain.heightAt(pos.x, pos.z);
    if (Math.abs(pos.y - T.rideHeight - floor) > 0.7 || waterLevel(pos.x, pos.z) > floor) return;
    const surface = ctx.terrain.surfaceAt(pos.x, pos.z);
    effects.burst(pos.x, floor, pos.z, surface === 'pad' ? count * 0.6 : count, speed, size);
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

  function respawn(): void {
    if (stowed) return;
    // (The zone on record is refreshed once a frame: just after a flight it can still name a
    // place on the world left behind.)
    const inside = ctx.state.zone ? zoneById(ctx.state.zone) : null;
    const zone = inside && inside.world === ctx.worlds.current.id ? inside : nearestZone(pos.x, pos.z);
    place(zone.spawn.x, zone.spawn.z, zone.spawn.heading);
    thrust = 1;
    kickDust(14, 2.4, 0.13);
    events.emit('rover:respawn');
  }

  /** Stand the rover back on its wheels where it is, a little above the surface it lies on. */
  function rightInPlace(): void {
    tiltedTime = 0;
    v1.set(pos.x, pos.y + 0.2, pos.z);
    const hit = physics.castRay(v1, DOWN, 8, body);
    const surface = hit ? hit.point.y : ctx.terrain.heightAt(pos.x, pos.z);
    const afloat = waterLevel(pos.x, pos.z) + S.floatHeight;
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
    wheelLength.fill(T.suspension.restLength);
    thrust = Math.max(thrust, 0.8);
    if (recoverT >= 1) {
      recovering = false;
      prevLinvel.set(0, 0, 0);
      airTime = 0;
    }
  }

  /**
   * Signal strength past the drivable radius: it fades with distance and with time spent out
   * there, and the rover is recalled when either runs out. Returns true if the rover was moved.
   */
  function checkLimits(dt: number): boolean {
    const here = ctx.worlds.current;
    const distance = Math.hypot(pos.x - here.center[0], pos.z - here.center[1]);
    const beyond = distance > here.radius;
    outsideTime = beyond ? outsideTime + dt : 0;
    // The ground is a surface, not a solid: squeezed through it (or put inside something that
    // pushed it through), the rover would sit under the world with nothing to drive on.
    buriedTime = pos.y < ctx.terrain.heightAt(pos.x, pos.z) - T.limits.buried ? buriedTime + dt : 0;
    if (
      distance > here.recallRadius ||
      outsideTime >= T.limits.dwell ||
      buriedTime >= T.limits.buriedDwell ||
      pos.y < T.fallY
    ) {
      respawn();
      return true;
    }
    if (beyond) {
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
      boostEnergy = Math.max(0, boostEnergy - dt / T.boost.duration);
      if (boostEnergy <= 0) boostSpent = true;
      if (!wanted || boostSpent) {
        boostWait = T.boost.regenDelay;
        setBoost(false);
      }
      return;
    }
    if (boostWait > 0) boostWait -= dt;
    else boostEnergy = Math.min(1, boostEnergy + dt / T.boost.regen);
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
    const pitch = (swellAt(pos.x + fx, pos.z + fz) - swellAt(pos.x - fx, pos.z - fz)) * rock + along * S.trim * hullWet;
    const roll = (swellAt(pos.x - fz, pos.z + fx) - swellAt(pos.x + fz, pos.z - fx)) * rock;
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

  /* ------------------------------------------------------------------- fixed step */

  function fixedUpdate(dt: number): void {
    // Put away: the body is out of the simulation, and nothing may move, recall or right it.
    if (stowed) return;
    readBody();
    if (recovering) {
      stepRecovery(dt);
      return;
    }
    if (checkLimits(dt)) return;

    const input = held ? HELD_INPUT : ctx.input.state;
    const throttle = clamp(input.throttle, -1, 1);
    const vFwd = linvel.dot(fwd);
    handbrake = input.brake;

    const level = waterLevel(pos.x, pos.z);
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

    // Steering: the lock shrinks with speed so the request never exceeds what the tyres can hold.
    const budget = feel.lateralAccel * (handbrake ? T.steer.handbrakeBoost : 1);
    const lock = Math.min(T.steer.max, Math.atan((budget * WHEELBASE) / Math.max(vFwd * vFwd, 1)));
    const steerTarget = clamp(input.steer, -1, 1) * lock;
    const centring = Math.abs(steerTarget) < Math.abs(steerAngle) || steerTarget * steerAngle < 0;
    const steerStep = (centring ? T.steer.returnRate : T.steer.rate) * dt;
    steerAngle += clamp(steerTarget - steerAngle, -steerStep, steerStep);

    updateBoost(dt, input.boost, input.boost && throttle > 0.1 && !handbrake);

    // Longitudinal: `drive` is the acceleration asked of the engine, `brake` a deceleration.
    let drive = 0;
    let brake = 0;
    const coasting = Math.abs(throttle) <= 0.02;
    const top = boostActive ? T.drive.boostSpeed : T.drive.topSpeed;
    if (coasting) {
      // Rolling resistance and the parking brake grow with the rover's weight, so the slopes
      // that hold it on the moon hold it on a heavier world too.
      brake = Math.abs(vFwd) < 0.6 ? T.drive.park * weight : held ? T.drive.brake : T.drive.coast * weight;
    } else if (throttle > 0) {
      if (vFwd < -0.8) brake = T.drive.brake * throttle;
      else if (vFwd > top) drive = -Math.min(T.drive.coast * 2, (vFwd - top) * T.drive.overspeed);
      else drive = (boostActive ? feel.boostAccel : feel.accel) * throttle * clamp01((top - vFwd) / T.drive.fade);
    } else if (vFwd > 0.8) {
      brake = T.drive.brake * -throttle;
    } else {
      drive = T.drive.reverseAccel * throttle * clamp01((T.drive.reverseSpeed + vFwd) / (T.drive.fade * 0.5));
    }
    // Tail lights: braking against the motion, backing up, or the handbrake. Not merely parked.
    braking = handbrake || held || throttle < -0.02 || (!coasting && brake > 0);

    // Tyres lose their bite on a face too steep to be terrain. Drive follows the axle that
    // leads: nose against a wall, the rears will not shove it up the face, yet reverse still
    // pulls the rover clear. Brakes go wheel by wheel, so nothing parks on a wall either.
    const leadBite =
      drive >= 0 ? Math.min(wheelBite[0], wheelBite[1]) : Math.min(wheelBite[2], wheelBite[3]);
    const mass = T.mass;
    const engineForce = ((drive * mass) / WHEEL_COUNT) * leadBite;
    const brakeImpulse = (brake * mass * dt) / WHEEL_COUNT;
    for (let i = 0; i < WHEEL_COUNT; i++) {
      const front = WHEELS[i].front;
      const bite = wheelBite[i];
      if (handbrake && !front) {
        // Locked rear wheels with little grip: the tail swings out, the fronts keep pulling.
        vehicle.setWheelEngineForce(i, 0);
        vehicle.setWheelBrake(i, ((T.drive.handbrake * mass * dt) / 2) * bite);
        vehicle.setWheelFrictionSlip(i, feel.handbrakeSlip);
        vehicle.setWheelSideFrictionStiffness(i, T.grip.handbrakeSide);
      } else {
        vehicle.setWheelEngineForce(i, handbrake ? engineForce * 1.4 : engineForce);
        vehicle.setWheelBrake(i, brakeImpulse * bite);
        vehicle.setWheelFrictionSlip(i, feel.slip);
        vehicle.setWheelSideFrictionStiffness(i, T.grip.side);
      }
      if (front) vehicle.setWheelSteering(i, steerAngle);
    }
    vehicle.updateVehicle(dt, rayFilter);

    // What the wheels found.
    contacts = 0;
    v3.set(0, 0, 0);
    const cosSteer = Math.cos(steerAngle);
    const sinSteer = Math.sin(steerAngle);
    for (let i = 0; i < WHEEL_COUNT; i++) {
      const wheel = WHEELS[i];
      const touching = vehicle.wheelIsInContact(i);
      wheelContact[i] = touching ? 1 : 0;
      wheelLength[i] = vehicle.wheelSuspensionLength(i) ?? T.suspension.restLength;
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

    // Parked on a slope: the wheel forces act before gravity is integrated, and never quite cancel
    // it, so the rover would creep downhill a few centimetres a second. Hold it like static
    // friction would: start the step with just enough uphill velocity that gravity, fed in over
    // the solver's sub-steps, moves it nowhere.
    if (coasting && contacts >= 3 && groundNormal.y > T.drive.slopeFull && linvel.lengthSq() < 0.25) {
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
    const turn = approach(focus ? 5 : 7, dt);
    headYaw += (yaw - headYaw) * turn;
    headPitch += (pitch - headPitch) * turn;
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

    // Whip antenna: a damped spring dragged about by the chassis.
    const wobble = calm ? 0.4 : 1;
    whipXVel += (-accel.z * 0.42 * wobble - whipX * 130 - whipXVel * 3.2) * step;
    whipZVel += (accel.x * 0.42 * wobble - whipZ * 130 - whipZVel * 3.2) * step;
    whipX = clamp(whipX + whipXVel * step, -1, 1);
    whipZ = clamp(whipZ + whipZVel * step, -1, 1);
    for (let i = 0; i < rig.antenna.length; i++) {
      rig.antenna[i].rotation.x = whipX * WHIP_SHARE[i];
      rig.antenna[i].rotation.z = whipZ * WHIP_SHARE[i];
    }

    // Lights and flames.
    tailLevel += ((braking ? 2.8 : 0.55) - tailLevel) * approach(18, dt);
    rig.tailLight.color.copy(tailColor).multiplyScalar(tailLevel);

    // No flame burns under water: afloat the nozzles are awash, and the boost throws a jet of
    // water instead (see emitEffects).
    const alight = 1 - smoothstep(S.awashFrom, S.awashFull, hullWet);
    thrust = Math.max(0, thrust - dt * 2.6);
    const flicker = 0.86 + 0.14 * Math.sin(elapsed * 71) * Math.sin(elapsed * 43);
    rig.thrusterFlare.visible = thrust * alight > 0.02;
    if (rig.thrusterFlare.visible) rig.thrusterFlare.scale.y = (0.15 + thrust * 0.75) * flicker * alight;

    boostGlow += ((boostActive ? 1 : 0) - boostGlow) * approach(boostActive ? 14 : 7, dt);
    rig.boostFlare.visible = boostGlow * alight > 0.03;
    if (rig.boostFlare.visible) rig.boostFlare.scale.z = boostGlow * (0.75 + 0.25 * flicker) * 0.95 * alight;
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
      const surface = terrain.surfaceAt(v1.x, v1.z);
      const slip = wheelSlip[i];
      // Loose regolith takes deep prints and throws dust; packed roads and the cleared zone pads
      // progressively less, though a sliding tyre marks any of them. Ramps, roofs and anything
      // else that is not terrain stay clean.
      const surfaceY = waterLevel(v1.x, v1.z);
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
      const loose = surface === 'pad' ? 0.3 : surface === 'road' ? 0.55 : 1;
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

      // Dust. Rolling dust comes off the rear wheels only (the fronts' would be hidden behind it)
      // and is laid by distance, so the plume stays unbroken at any speed; sliding wheels all smoke.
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
          0.11 + Math.random() * 0.09 + slip * 0.07 + (boostActive ? 0.04 : 0),
          1.3 + Math.random() * 1.2,
          floor,
        );
      }
    }

    // Boost trail from both rear nozzles; awash, they leave no streak of light.
    const awash = hullWet > S.awashFrom;
    v2.set(1, 0, 0).applyQuaternion(quaternion).multiplyScalar(0.055);
    for (let i = 0; i < rig.boosters.length; i++) {
      if (boostGlow < 0.25 || ctx.reducedMotion || awash) {
        effects.endBoostTrail(i);
        continue;
      }
      const nozzle = rig.boosters[i];
      v1.set(nozzle[0], nozzle[1], nozzle[2] + 0.25).applyQuaternion(quaternion).add(position);
      effects.boostTrail(i, v1.x - v2.x, v1.y - v2.y, v1.z - v2.z, v1.x + v2.x, v1.y + v2.y, v1.z + v2.z, boostGlow);
    }

    const ground = terrain.heightAt(position.x, position.z);
    const surfaceY = waterLevel(position.x, position.z);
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
    effects.begin(elapsed);
    emitEffects(dt);
    effects.update(dt);
  }

  /* ------------------------------------------------------------------------ wiring */

  /**
   * Take on a world's weight. The physics world's own gravity never changes (it is the moon's):
   * the chassis carries a gravity scale instead, and everything here that reckons with gravity
   * (the springs, so the ride height stays; the hop; the slope hold; buoyancy; the dust) follows.
   */
  function applyWorld(def: WorldDef): void {
    gravity = Math.abs(def.gravity);
    weight = gravity / GRAVITY;
    feel = WORLD_FEEL[def.id];
    body.setGravityScale(def.gravity / CONFIG.physics.gravity, true);
    const rates = suspensionFor(gravity);
    for (let i = 0; i < WHEEL_COUNT; i++) {
      vehicle.setWheelSuspensionStiffness(i, rates.stiffness);
      vehicle.setWheelSuspensionCompression(i, rates.compression);
      vehicle.setWheelSuspensionRelaxation(i, rates.relaxation);
      vehicle.setWheelMaxSuspensionForce(i, rates.maxForce);
      vehicle.setWheelFrictionSlip(i, feel.slip);
    }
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
      // At rest, so the engine note and anything else that reads the speed falls silent.
      body.setLinvel(ZERO, false);
      body.setAngvel(ZERO, false);
      body.setEnabled(false);
      prevLinvel.set(0, 0, 0);
      accel.set(0, 0, 0);
      velocity.set(0, 0, 0);
      speed = 0;
      thrust = 0;
      boostGlow = 0;
      group.visible = false;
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
      if (!held && !stowed) hopBuffer = T.hop.buffer;
    }),
    events.on('action:reset', () => {
      if (recovering || stowed) return;
      if (up.y < T.recover.uprightUp) rightInPlace();
      else respawn();
    }),
    events.on('world:change', ({ to }) => applyWorld(worldById(to))),
  ];

  applyWorld(ctx.worlds.current);
  place(spawn.x, spawn.z, spawn.heading);

  return {
    group,
    body,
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
      place(x, z, h, surfaceY);
      events.emit('rover:teleport');
    },
    respawn,
    refillBoost(amount = 1) {
      boostEnergy = Math.min(1, boostEnergy + Math.max(0, amount));
    },
    setHeld(value) {
      held = value;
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
    makeGhost(color = PALETTE.glass) {
      // Every ghost draws the same merged copy of the rig; it is built when the first one is asked for.
      ghostGeometry ??= buildGhostGeometry();
      return createGhost(ghostGeometry, color);
    },
    fixedUpdate,
    update,
    dispose() {
      for (const off of unsubscribe) off();
      world.removeVehicleController(vehicle);
      physics.remove(handle);
      effects.dispose();
      rig.dispose();
      ghostGeometry?.dispose();
      ghostGeometry = null;
    },
  };
}
