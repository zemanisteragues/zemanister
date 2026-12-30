import assert from 'node:assert/strict';
import test from 'node:test';
import { Raycaster, Vector3 } from 'three';
import { runnerImport } from 'vite';

const { module: { CONFIG, FRESH, NO_GROUND, TUNING, WORLDS, engine, simulation, zoneById } } =
  await runnerImport('./tests/integration/rapier-fixture.mjs', { configFile: false });

const dt = CONFIG.physics.fixedDt;
const spawn = zoneById(WORLDS.moon.home).spawn;
const bowl = { x: 74.3, z: -82.8, radius: 4, depth: 1, rim: 0.25 };

function near(actual, expected, tolerance = 0.001) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `expected ${expected} ± ${tolerance}, got ${actual}`);
}

// Compare the actual indexed triangles, the height lookup and Rapier independently.
function groundAt(sim, x, z, world = 'moon') {
  const object = sim.terrain.of(world).object;
  object.updateWorldMatrix(true, true);
  const drawn = new Raycaster(new Vector3(x, 50, z), new Vector3(0, -1, 0)).intersectObject(object)[0];
  const hit = sim.ray(x, z);
  assert.ok(drawn && hit, `missing ground at ${x}, ${z}`);
  const height = sim.terrain.heightAt(x, z);
  near(hit.point.y, height);
  near(drawn.point.y, height);
  assert.ok(hit.normal.y > 0);
  return hit;
}

test('boot installs the prepared Moon surface once, with a solid field before texture upload', async t => {
  const { physics, before, boot, terrain, uploads, worlds } = await simulation(t);
  assert.equal(physics.rapier, engine);
  assert.deepEqual(before, { colliders: 0, uploads: 0, parent: null });
  const surface = boot.prepared.surface;
  const ground = await terrain.ensure('moon');
  assert.equal(ground.object, surface.object);
  assert.equal(ground.object.parent, worlds.root('moon'));
  assert.equal(physics.world.colliders.len(), 1);
  assert.ok(uploads.length > 0);
  assert.deepEqual(uploads.map(u => u.texture), surface.textures);
  assert.ok(uploads.every(u => u.colliders === 1));
  assert.throws(() => terrain.release('moon'), /home world/);
  assert.equal(terrain.of('moon'), ground);
});

test('landing, launch and crater slopes agree across Three.js triangles, terrain and Rapier', async t => {
  const sim = await simulation(t);
  sim.advance();
  for (const { x, z } of [spawn, WORLDS.moon.pad]) {
    assert.equal(sim.terrain.surfaceAt(x, z), 'pad');
    near(groundAt(sim, x, z).point.y, 0);
  }
  const { cellSize } = sim.boot.prepared.field;
  for (const { x, z } of sim.terrain.craters.slice(0, 5)) {
    const left = Math.floor(x / cellSize) * cellSize;
    const top = Math.floor(z / cellSize) * cellSize;
    // Both sides of the cell diagonal, including points off its symmetry axis.
    for (const [u, v] of [[0.2, 0.3], [0.4, 0.6], [0.9, 0.65]]) {
      groundAt(sim, left + u * cellSize, top + v * cellSize);
    }
  }
});

test('the rover stays parked under throttle until released, then drives and teleports without residual momentum', async t => {
  const { advance, rover, input, events } = await simulation(t, { rover: true });
  rover.setHeld(true);
  input.state.throttle = 1;
  advance(90);
  assert.ok(rover.grounded);
  near(rover.position.z, spawn.z, 0.02);
  near(rover.position.y, TUNING.rideHeight, 0.02);
  rover.setHeld(false);
  advance(75);
  assert.ok(rover.speed > 5 && rover.position.z < spawn.z - 3);
  input.state.throttle = 0;
  let teleports = 0;
  events.on('rover:teleport', () => teleports++);
  rover.teleport(spawn.x, spawn.z, spawn.heading);
  assert.equal(teleports, 1);
  near(rover.body.linvel().z, 0);
  advance();
  near(rover.group.position.z, spawn.z, 0.02);
  near(rover.position.z, spawn.z, 0.02);
});

test('a buffered hop lifts the chassis off the pad and the suspension catches the landing', async t => {
  const { advance, rover, events } = await simulation(t, { rover: true });
  advance(60);
  assert.ok(rover.grounded);
  events.emit('action:hop');
  advance(20);
  assert.equal(rover.grounded, false);
  assert.ok(rover.position.y > TUNING.rideHeight + 1);
  assert.ok(rover.velocity.y > 0);
  advance(180);
  assert.ok(rover.grounded);
  near(rover.position.y, TUNING.rideHeight, 0.02);
  near(rover.velocity.y, 0, 0.1);
});

test('a meteor updates the same collider and visible tiles before the next wheel ray', async t => {
  const sim = await simulation(t);
  sim.advance();
  const moon = sim.terrain.of('moon');
  const before = groundAt(sim, bowl.x, bowl.z);
  assert.equal(moon.dig({ ...bowl, radius: NaN }), false);
  assert.equal(moon.fresh.length, 0);
  assert.equal(moon.dig(bowl), true);
  const after = groundAt(sim, bowl.x, bowl.z);
  assert.equal(after.collider.handle, before.collider.handle);
  assert.ok(after.point.y < before.point.y - 0.7);
  sim.advance();
  const second = { ...bowl, x: bowl.x - 33 };
  assert.equal(moon.dig(second), true);
  assert.equal(groundAt(sim, second.x, second.z).collider.handle, before.collider.handle);
  near(groundAt(sim, bowl.x, bowl.z).point.y, after.point.y);
  assert.equal(sim.physics.world.colliders.len(), 1);
  assert.deepEqual(moon.fresh, [bowl, second]);
});

test('digging wakes nearby props while a distant sleeper recovers its exact pose and axis locks', async t => {
  const { advance, ball, physics, terrain } = await simulation(t);
  const local = ball(spawn.x, spawn.z);
  const far = ball(spawn.x + 19, spawn.z).body;
  far.setEnabledTranslations(false, true, true, false);
  advance(4);
  assert.ok(local.body.isSleeping() && far.isSleeping());
  const translation = far.translation();
  const rotation = far.rotation();
  const axes = far.effectiveInvMass();
  assert.ok(axes.x === 0 && axes.y > 0 && axes.z > 0);
  assert.equal(terrain.of('moon').dig({ ...bowl, x: spawn.x, z: spawn.z }), true);
  assert.equal(local.body.isSleeping(), false);
  // A dig happens after terrain.fixedUpdate and before Physics.step.
  physics.step(dt);
  advance(60);
  assert.ok(local.body.translation().y < -0.2);
  assert.ok(far.isSleeping());
  assert.deepEqual(far.translation(), translation);
  assert.deepEqual(far.rotation(), rotation);
  assert.deepEqual(far.effectiveInvMass(), axes);
});

test('rays ignore triggers, can exclude the falling rock and report a single real ground impact', async t => {
  const { advance, ball, events, physics, ray, rapier } = await simulation(t);
  const { x, z } = spawn;
  const impacts = [];
  events.on('physics:impact', event => impacts.push(event));
  const rock = ball(x, z, 4, { startAsleep: false, impact: 'rock', restitution: 0 });
  physics.addStatic(rapier.ColliderDesc.ball(1).setSensor(true), { position: { x, y: 8, z } });
  advance();
  assert.equal(ray(x, z).collider.handle, rock.body.collider(0).handle);
  const ground = ray(x, z, rock.body);
  near(ground.point.y, 0);
  advance(150);
  assert.equal(impacts.length, 1);
  const [impact] = impacts;
  assert.equal(impact.kind, 'rock');
  assert.equal(impact.other, 'ground');
  assert.equal(impact.otherCollider.handle, ground.collider.handle);
  assert.ok(impact.force > 0);
  near(rock.object.position.y, 0.5, 0.01);
});

test('a buried loose body returns to its spawn asleep with no velocity or interpolation trail', async t => {
  const { advance, ball, physics } = await simulation(t);
  const { object, body } = ball(spawn.x, spawn.z);
  advance(3);
  body.setTranslation({ x: 2, y: -1, z: 3 }, true);
  body.setLinvel({ x: 2, y: 3, z: -1 }, true);
  advance();
  physics.sync(0.25);
  assert.deepEqual(object.position.toArray(), [spawn.x, 0.5, spawn.z]);
  assert.equal(body.isSleeping(), true);
  near(new Vector3().copy(body.linvel()).length(), 0);
});

test('Mars loads once, has local gravity and releases its ground without disturbing the Moon', async t => {
  const sim = await simulation(t);
  const { terrain, physics, worlds, advance, ball, ray } = sim;
  const { x, z } = zoneById(WORLDS.mars.port).spawn;
  assert.equal(terrain.heightAt(x, z), NO_GROUND);
  const first = terrain.ensure('mars');
  assert.equal(terrain.ensure('mars'), first);
  const mars = await first;
  advance();
  assert.equal(physics.world.colliders.len(), 2);
  assert.equal(mars.object.parent, worlds.root('mars'));
  assert.equal(terrain.surfaceAt(x, z), 'pad');
  groundAt(sim, x, z, 'mars');
  const dropping = { startAsleep: false, linearDamping: 0 };
  const a = ball(spawn.x, spawn.z, 15, dropping);
  const b = ball(x, z, 15, dropping);
  advance(30);
  near(a.body.linvel().y, WORLDS.moon.gravity * 30 * dt);
  near(b.body.linvel().y, WORLDS.mars.gravity * 30 * dt);
  assert.equal(b.object.parent, worlds.root('mars'));
  physics.remove(a);
  physics.remove(b);
  terrain.release('mars');
  advance();
  assert.equal(mars.object.parent, null);
  assert.equal(terrain.surfaceAt(x, z), 'void');
  assert.equal(ray(x, z), null);
  assert.equal(physics.world.colliders.len(), 1);
  groundAt(sim, spawn.x, spawn.z);
});

test('releasing while shaders compile disposes the stale ground and preserves its replacement', async t => {
  const { terrain, renderer, physics, worlds } = await simulation(t);
  const started = Promise.withResolvers();
  const finish = Promise.withResolvers();
  renderer.compileAsync = object => {
    started.resolve(object);
    return finish.promise;
  };
  const cancelled = terrain.ensure('mars');
  const stale = await started.promise;
  assert.equal(stale.parent, worlds.root('mars'));
  assert.equal(physics.world.colliders.len(), 2);
  terrain.release('mars');
  renderer.compileAsync = async () => {};
  const replacement = await terrain.ensure('mars');
  finish.resolve();
  await assert.rejects(cancelled, /released/);
  assert.equal(stale.parent, null);
  assert.equal(terrain.of('mars'), replacement);
  assert.equal(worlds.root('mars').children.length, 1);
  assert.equal(replacement.object.parent, worlds.root('mars'));
  assert.equal(physics.world.colliders.len(), 2);
});

test('Mercury keeps a dig across release and rebuild, then clearing records restores the old ground', async t => {
  const sim = await simulation(t);
  const { terrain, events, advance } = sim;
  const [cx, cz] = WORLDS.mercury.center;
  const crater = { x: cx + 75.5, z: cz - 34.2, radius: 3.5, depth: 0.9, rim: 0.17 };
  const { x, z } = crater;
  const mercury = await terrain.ensure('mercury');
  const original = mercury.heightAt(x, z);
  assert.equal(mercury.dig(crater), true);
  const dug = mercury.heightAt(x, z);
  assert.ok(dug < original - 0.5);
  window.dispatchEvent(new Event('pagehide'));
  assert.ok(window.localStorage.getItem(FRESH.key));
  terrain.release('mercury');
  const restored = await terrain.ensure('mercury');
  advance();
  assert.deepEqual(restored.fresh, [crater]);
  near(groundAt(sim, x, z, 'mercury').point.y, dug);
  events.emit('activity:records');
  assert.equal(window.localStorage.getItem(FRESH.key), null);
  terrain.release('mercury');
  const clean = await terrain.ensure('mercury');
  advance();
  assert.equal(clean.fresh.length, 0);
  near(groundAt(sim, x, z, 'mercury').point.y, original);
});
