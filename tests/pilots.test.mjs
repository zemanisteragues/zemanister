/** Pilot checks with real swept colliders and winch queries, without WebGL. */
import assert from 'node:assert/strict';
import test from 'node:test';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { runnerImport } from 'vite';

await RAPIER.init();
const { module: { createPilots } } = await runnerImport('./src/expedition/pilots.ts', { configFile: false });
const { module: { EventBus, Physics, createRover, WORLDS } } = await runnerImport('./tests/pilot-rover.mjs', { configFile: false });

function field(t, { wall = false, ground = true } = {}) {
  const values = new Map();
  const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  const world = new RAPIER.World({ x: 0, y: -6.3, z: 0 });
  if (ground) world.createCollider(RAPIER.ColliderDesc.cuboid(100, 0.5, 100).setTranslation(0, -0.5, 0));
  if (wall) world.createCollider(RAPIER.ColliderDesc.cuboid(5, 1.5, 0.23).setTranslation(0, 1.5, -7));
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 0.86, 0));
  world.createCollider(RAPIER.ColliderDesc.cuboid(0.85, 0.45, 1.2).setMass(260), body);
  world.step();
  const input = { throttle: 0, steer: 0, boost: false, hop: false, brake: false };
  const rover = {
    body, grounded: true, held: false, heading: 0, speed: 0,
    position: new THREE.Vector3(0, 0.86, 0), quaternion: new THREE.Quaternion(),
    setHeld(value) { this.held = value; },
    setExpedition(level, health) { this.tune = [level, health]; },
    addPush(load) {
      this.load = load;
      return { remove: () => { this.load = null; } };
    },
  };
  const ctx = {
    rover, scene: new THREE.Scene(), events: new EventBus(), rapier: RAPIER,
    cameraRig: { subject: null, setSubject(next) { this.subject = next; } },
    state: { started: true }, activities: { current: null }, flight: { busy: false },
    worlds: { current: { gravity: -6.3, fallY: -20 } }, input: { state: input },
    physics: {
      world,
      castRay(origin, direction, length, excludeBody) {
        const hit = world.castRayAndGetNormal(new RAPIER.Ray(origin, direction), length, true,
          RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, excludeBody);
        if (hit) return { normal: hit.normal, point: origin.clone().addScaledVector(direction, hit.timeOfImpact) };
      },
    },
  };
  const pilots = createPilots(ctx);
  function drive(frames, axes = {}) {
    Object.assign(input, axes);
    for (let i = 0; i < frames; i++) {
      pilots.fixedUpdate(1 / 60);
      world.step();
      pilots.update(1 / 60, i / 60);
    }
  }
  t.after(() => {
    pilots.dispose();
    world.free();
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  });
  return { ctx, rover, pilots, world, drive };
}

test('EVA walks, stops at a wall, jets over it and hands back the camera and rover', t => {
  const { ctx, rover, pilots, drive, world } = field(t, { wall: true });
  pilots.command('suit');
  assert.equal(pilots.debug.mode, 'suit');
  assert.ok(rover.held);
  drive(180, { throttle: 1 });
  assert.ok(pilots.position.z > -6.77 && pilots.position.z < -6, `wall at ${pilots.position.z}`);
  assert.ok(pilots.position.y < 0.06);
  assert.ok(ctx.cameraRig.subject.position.distanceTo(pilots.position) < 1.2);
  assert.equal(rover.position.z, 0);
  drive(108, { hop: true });
  assert.ok(pilots.position.y > 4 && pilots.position.z < -8);
  drive(104, { throttle: 0, hop: false, brake: true, steer: -0.25 });
  assert.ok(pilots.position.y < 0.08 && ctx.cameraRig.subject.heading < -0.5);
  pilots.command('return');
  assert.equal(pilots.position, rover.position);
  assert.equal(rover.held, false);
  assert.equal(ctx.cameraRig.subject, null);
  assert.equal(world.bodies.len(), 1);
  assert.equal(ctx.scene.children.some(object => object.visible), false);
});

test('a scout can hover, reaches the limit, earns an upgrade and exits on teleport', t => {
  const { ctx, rover, pilots, drive } = field(t);
  pilots.command('upgrade');
  assert.deepEqual(rover.tune, [1, 100]);
  pilots.command('upgrade');
  assert.equal(pilots.debug.level, 1);
  pilots.command('drone');
  drive(60, { hop: true, throttle: 1, boost: true });
  drive(240, { hop: false });
  const altitude = pilots.position.y;
  assert.ok(altitude > 7);
  assert.ok(pilots.debug.range <= 55.01 && pilots.debug.range > 54.9);
  assert.equal(pilots.debug.earned, 2);
  drive(100);
  assert.ok(Math.abs(altitude - pilots.position.y) < 0.01);
  pilots.command('upgrade');
  assert.equal(rover.tune[0], 2);
  pilots.award();
  pilots.command('upgrade');
  assert.equal(rover.tune[0], 3);
  const beforeShift = pilots.position.clone();
  const carry = new THREE.Vector3(12, 1, -3);
  rover.position.add(carry);
  ctx.events.emit('rover:shift', { dx: carry.x, dy: carry.y, dz: carry.z, by: 'carry' });
  assert.ok(pilots.position.equals(beforeShift.add(carry)));
  assert.ok(ctx.cameraRig.subject.position.equals(pilots.position));
  ctx.events.emit('rover:teleport');
  assert.equal(rover.held, false);
  assert.equal(ctx.cameraRig.subject, null);
  assert.equal(pilots.active, false);
});

test('winch pulls toward a solid pin and releases on brake', t => {
  const { rover, pilots, drive } = field(t);
  pilots.command('grapple');
  assert.equal(pilots.debug.grappling, true);
  const force = new THREE.Vector3();
  rover.load.sample(rover.position, { x: 0, y: 0, z: 0 }, force);
  assert.ok(force.z < -23 && force.y < 0 && Math.abs(force.x) < 0.001);
  drive(1, { brake: true });
  assert.equal(rover.load, null);
  assert.equal(pilots.debug.grappling, false);
});

test('open space cannot support the suit or magnetic anchor', t => {
  const { ctx, rover, pilots } = field(t, { ground: false });
  pilots.command('suit');
  assert.equal(pilots.active, false);
  pilots.command('grapple');
  assert.equal(pilots.debug.grappling, false);
  assert.equal(rover.held, false);
  assert.equal(ctx.scene.children.some(object => object.visible), false);
});

test('impacts dent the hull once and produce a short burst, armour reduces damage and repairs restore full power', t => {
  const { ctx, rover, pilots, drive } = field(t);
  const pool = ctx.scene.getObjectByName('Impact sparks');
  assert.equal(pool.visible, false);
  const hit = () => ctx.events.emit('physics:impact', { kind: 'metal', other: 'rover', force: 145000 });
  hit();
  const loss = 100 - pilots.debug.health;
  assert.ok(loss > 5);
  assert.ok(pilots.debug.sparks);
  assert.equal(pool.visible, true);
  hit();
  assert.equal(pilots.debug.health, 100 - loss);
  drive(50);
  assert.equal(pilots.debug.sparks, false);
  assert.equal(pool.visible, false);
  pilots.command('repair');
  assert.deepEqual(rover.tune, [0, 100]);
  pilots.award();
  pilots.award();
  for (let i = 0; i < 3; i++) pilots.command('upgrade');
  hit();
  assert.equal(pilots.debug.health, 100 - Math.ceil(loss / 2));
  assert.deepEqual(rover.tune, [3, pilots.debug.health]);
});

async function liveRover(t) {
  const scene = new THREE.Scene();
  const events = new EventBus();
  const physics = await Physics.create(scene, events, RAPIER);
  const input = { throttle: 0, steer: 0, boost: false, brake: false, hop: false };
  const ctx = {
    scene, events, physics, rapier: physics.rapier, input: { state: input },
    cameraRig: { subject: null, setSubject(next) { this.subject = next; } },
    state: { started: true }, worlds: { current: WORLDS.moon, at() { return this.current; } },
    terrain: { heightAt: () => 0, normalAt: (x, z, out) => out.set(0, 1, 0), surfaceAt: () => 'road' },
    quality: { settings: { detail: 1, shadows: false } }, activities: { current: null },
    interactions: { focused: null }, flight: { busy: false },
  };
  physics.addStaticBox({ x: 0, y: -0.5, z: 0 }, { x: 320, y: 0.5, z: 320 });
  const rover = ctx.rover = createRover(ctx);
  const pilots = createPilots(ctx);
  t.after(() => {
    pilots.dispose();
    rover.dispose();
    physics.world.free();
  });
  let elapsed = 0;
  const dt = 1 / 60;
  function step(count) {
    for (let i = 0; i < count; i++) {
      elapsed += dt;
      rover.fixedUpdate(dt);
      pilots.fixedUpdate(dt);
      physics.step(dt);
      physics.sync(0);
      rover.update(dt, elapsed);
      pilots.update(dt, elapsed);
    }
  }
  return { scene, ctx, physics, rover, pilots, step, input, events };
}

test('the live rover pulls, sheds moving plates in one draw, repairs and preserves trial settings', async t => {
  const { ctx, rover, pilots, step, input, events } = await liveRover(t);
  const plates = rover.group.getObjectByName('rover-armour');
  assert.ok(plates.isInstancedMesh && !plates.castShadow);
  assert.equal(plates.material, rover.group.getObjectByName('rover-hull').material);
  const fitted = plates.instanceMatrix.array.slice();
  const initial = plates.instanceMatrix.version;
  rover.teleport(-3, 76, 0);
  step(30);
  pilots.command('grapple');
  step(72);
  assert.ok(rover.position.z < 66 && rover.speed > 10, 'Winch must overcome the parking brake without throttle');
  assert.equal(plates.instanceMatrix.version, initial, 'No idle plate uploads');

  rover.teleport(-3, 76, 0, 13);
  assert.equal(pilots.debug.grappling, false);
  for (let i = 0; i < 180 && !pilots.debug.debris; i++) step(1);
  assert.ok(pilots.debug.plates < 6 && pilots.debug.debris > 0);
  assert.ok(pilots.debug.sparks);
  const falling = plates.instanceMatrix.array.slice();
  step(10);
  assert.notDeepEqual(plates.instanceMatrix.array, falling);
  assert.equal(plates.count, 6);
  step(150);
  assert.equal(pilots.debug.debris, 0);
  assert.equal(plates.count, pilots.debug.plates);
  pilots.command('repair');
  assert.equal(plates.count, 6);
  assert.deepEqual(plates.instanceMatrix.array, fitted);

  pilots.command('suit');
  assert.equal(pilots.active, true);
  rover.setHeld(true);
  events.emit('activity:countdown', { count: 3, id: 'test' });
  assert.equal(rover.held, true, 'Returning from EVA must preserve the countdown hold');
  rover.setHeld(false);
  assert.equal(rover.held, false);
  function launch(level, health, trial) {
    ctx.activities.current = trial ? {} : null;
    rover.teleport(-3, 76, 0);
    rover.setExpedition(level, health);
    rover.refillBoost();
    input.throttle = 1;
    input.boost = true;
    step(80);
    const reading = { energy: rover.boostEnergy, speed: rover.speed };
    input.boost = false;
    step(8);
    return reading;
  }
  const stock = launch(0, 100, false);
  const field = launch(1, 0, false);
  const trial = launch(1, 0, true);
  assert.ok(field.energy > stock.energy + 0.08 && field.speed < stock.speed - 1);
  assert.ok(Math.abs(stock.energy - trial.energy) < 1e-6 && Math.abs(stock.speed - trial.speed) < 0.001);
});

const JETS = { speed: 13, reverse: 6, climb: 4.5, response: 3.5, turn: 1.82 };

test('hover ceiling and hands-off landing work over terrain and raised colliders, leaving ordinary space flight free', async t => {
  const { ctx, rover, step, input, physics, pilots } = await liveRover(t);
  ctx.expedition = { hovering: true, landing: false };
  for (const base of [0, 3]) {
    if (base) physics.addStaticBox({ x: 0, y: 1.5, z: 0 }, { x: 5, y: 1.5, z: 5 });
    rover.teleport(0, 0, 0, base);
    rover.setWeightless(JETS);
    Object.assign(input, { throttle: 0, steer: 0, hop: true });
    step(300);
    assert.ok(Math.abs(rover.position.y - 12) < 0.07, `ceiling ${rover.position.y}`);
    const gust = rover.addPush({ sample(_p, _v, out) { out.y = 24; } });
    step(45);
    assert.ok(rover.position.y <= 12.01, 'A gust must not push through the ceiling');
    gust.remove();
    Object.assign(input, { throttle: 1, steer: 1, hop: true, brake: true });
    ctx.expedition.landing = true;
    for (let i = 0; i < 180 && rover.weightless; i++) step(1);
    assert.equal(rover.weightless, false);
    assert.ok(Math.abs(rover.position.y - (base + 0.86)) < 0.14);
    assert.ok(Math.abs(rover.position.z) < 0.1 && Math.abs(rover.heading) < 0.1);
    Object.assign(input, { throttle: 0, steer: 0, hop: false, brake: false });
    ctx.expedition.landing = false;
    step(30);
    assert.equal(rover.grounded, true);
    assert.equal(pilots.debug.health, 100);
  }
  ctx.expedition.hovering = false;
  rover.setWeightless(JETS);
  input.hop = true;
  step(240);
  assert.ok(rover.position.y > 17);
});

test('hover carries around a curved rim and guards a sea boundary, then lands afloat', async t => {
  const { ctx, rover, input, step, events } = await liveRover(t);
  let carries = 0;
  events.on('rover:shift', event => { if (event.by === 'edge') carries++; });
  ctx.expedition = { hovering: true, landing: false };
  rover.teleport(0, -278, 0, 4);
  rover.setWeightless(JETS);
  input.throttle = 1;
  step(80);
  assert.equal(carries, 1);
  assert.ok(rover.position.z > 250 && rover.weightless);
  ctx.worlds.current = { ...WORLDS.earth, center: [0, 0] };
  const sea = { level: 3 };
  ctx.water = { bodyAt: () => sea, levelAt: () => sea.level, splash() {} };
  rover.teleport(0, -196, 0, 6);
  rover.setWeightless(JETS);
  input.boost = true;
  step(240);
  assert.ok(rover.position.z >= -205 && rover.position.z < -201);
  assert.ok(Math.abs(rover.position.y - (sea.level + 0.91)) < 0.08, `water hover ${rover.position.y}`);
  ctx.expedition.landing = true;
  input.throttle = 0;
  input.boost = false;
  step(120);
  assert.equal(rover.weightless, false);
  assert.equal(rover.swimming, true);
  assert.ok(Math.abs(rover.position.y - (sea.level + 0.14)) < 0.15);
});
