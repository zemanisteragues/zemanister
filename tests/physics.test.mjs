/**
 * Mechanical checks for the rover and the ground it crosses. Use the actual world
 * data and the same calculations the rover and camera use, without starting WebGL.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { runnerImport } from 'vite';

const { module: game } = await runnerImport('./tests/game.mjs', { configFile: false });
const {
  WORLD_LIST, WORLDS, TUNING, WHEELS, WHEEL_COUNT, GRAVITY, SUSPENSION_TOP_Y, suspensionFor,
  EDGE, edgeImage, edgeLevel, edgeWeight, edgeTail, dropAt,
  RING, ROLL, ringImage, ringNear, ringMap, ringCentre,
} = game;

function near(actual, expected, label) {
  assert.ok(Math.abs(actual - expected) < 1e-9, `${label} expected ${expected}, got ${actual}`);
}

test('the drive axles use the same wheel order and dimensions as the chassis', () => {
  const { halfTrack, halfBase } = TUNING.wheel;
  assert.equal(WHEELS.length, WHEEL_COUNT);
  // The drive solver indexes 0 and 1 when moving forward, 2 and 3 in reverse.
  assert.deepEqual(WHEELS.map(({ side, front }) => [side, front]), [
    [-1, true], [1, true], [-1, false], [1, false],
  ]);
  for (const { x, z, side, front } of WHEELS) {
    assert.equal(x, side * halfTrack);
    assert.equal(z, front ? -halfBase : halfBase);
  }
});

test('the suspension supports local weight at the same ride height on every world', () => {
  const { mass, wheel, suspension, rideHeight } = TUNING;
  assert.equal(GRAVITY, -WORLDS.moon.gravity);
  // Measure compression from the actual hard points with the tyres touching the ground.
  const loadedLength = rideHeight + SUSPENSION_TOP_Y - wheel.radius;
  const compression = suspension.restLength - loadedLength;
  assert.ok(compression > 0 && compression < suspension.travel);
  for (const { id, gravity } of WORLD_LIST) {
    const weight = -gravity * mass;
    const { stiffness, maxForce } = suspensionFor(-gravity);
    const support = compression * stiffness * mass;
    near(support * WHEEL_COUNT, weight, `${id} spring support`);
    assert.ok(maxForce > support, `${id} has force left for bumps`);
    near(maxForce / weight, suspension.maxForceWeights, `${id} force cap`);
  }
});

test('both damper rates keep their Moon damping ratio as the springs stiffen', () => {
  const stock = TUNING.suspension;
  for (const { id, gravity } of WORLD_LIST) {
    const rates = suspensionFor(-gravity);
    for (const damper of ['compression', 'relaxation']) {
      near(rates[damper] / Math.sqrt(rates.stiffness), stock[damper] / Math.sqrt(stock.stiffness), `${id} ${damper}`);
    }
  }
});

test('boost increases drive and the handbrake releases rear grip across world overrides', () => {
  for (const { id, feel } of WORLD_LIST) {
    assert.ok(feel.boostAccel > feel.accel, `${id} boost acceleration`);
    assert.ok((feel.boostSpeed ?? TUNING.drive.boostSpeed) > (feel.topSpeed ?? TUNING.drive.topSpeed), `${id} boost speed`);
    assert.ok(feel.handbrakeSlip < feel.slip, `${id} rear grip`);
  }
  // On the ice the steering can ask for more sideways acceleration than the tyres can supply.
  const grip = world => -world.gravity * world.feel.slip;
  assert.ok(WORLDS.uranus.feel.lateralAccel > grip(WORLDS.uranus));
  assert.ok(WORLDS.moon.feel.lateralAccel <= grip(WORLDS.moon));
});

test('only curved rims bend the ground and carry the rover across the centre', () => {
  for (const world of WORLD_LIST) {
    const [x, z] = world.center;
    assert.equal(edgeImage(world, x, z, {}), false, world.id);
    const curved = world.surface === 'field' && world.rim.kind === 'curve';
    assert.equal(edgeImage(world, x + world.radius + EDGE.reach, z, {}), curved, world.id);
    const drop = dropAt(world, x + world.radius + EDGE.fallRun, z, x, z, 0, 0);
    near(drop, curved ? world.rim.fall : 0, world.id);
  }
});

test('a curved rim crossing preserves the ground pattern and the visible slope', () => {
  for (const world of WORLD_LIST) {
    if (world.surface !== 'field' || world.rim.kind !== 'curve') continue;
    const [cx, cz] = world.center;
    const past = EDGE.reach + 0.01; // One centimetre over the carry threshold.
    for (let degrees = 0; degrees < 360; degrees += 5) {
      const label = `${world.id} at ${degrees}°`;
      const angle = degrees * Math.PI / 180;
      const x = cx + Math.cos(angle) * (world.radius + past);
      const z = cz + Math.sin(angle) * (world.radius + past);
      const to = {};
      assert.ok(edgeImage(world, x, z, to), label);
      assert.ok((x - cx) * (to.x - cx) + (z - cz) * (to.z - cz) < 0, label);
      for (const steps of [(to.x - x) / EDGE.lattice, (to.z - z) / EDGE.lattice]) {
        near(steps, Math.round(steps), label);
      }
      const landed = Math.hypot(to.x - cx, to.z - cz) - world.radius;
      assert.ok(landed < EDGE.reach, `${label} must not immediately cross back`);
      assert.equal(edgeLevel(landed), 1, label);
      assert.equal(edgeWeight(landed), 1, label);
      let previousDrop = 0;
      for (const d of [EDGE.flat, EDGE.hinge, EDGE.hinge + EDGE.lattice]) {
        const before = dropAt(world, x + d, z, x, z, edgeWeight(past), edgeTail(past));
        const after = dropAt(world, to.x + d, to.z, to.x, to.z, edgeWeight(landed), edgeTail(landed));
        if (d === EDGE.flat) near(before, 0, `${label} level under the rover`);
        else assert.ok(before > previousDrop, `${label} ground falls away at ${d} m`);
        near(after, before, `${label} drop at ${d} m`);
        previousDrop = before;
      }
    }
  }
});

test('the Wheel joins in both directions without moving the drawn rover or changing lanes', t => {
  const saved = { ...ROLL };
  t.after(() => Object.assign(ROLL, saved));
  const world = WORLDS.wheel;
  const [cx, cz] = world.center;
  const x = cx + WHEELS[1].x;
  Object.assign(ROLL, { active: true, centre: cz, flat: RING.flat });
  for (const direction of [-1, 1]) {
    const z = cz + direction * (RING.length / 2 + RING.hold);
    const to = {};
    assert.ok(ringImage(world, x, z, to));
    assert.equal(to.x, x);
    near(to.z, cz - direction * (RING.length / 2 - RING.hold), 'opposite end');
    near(ringNear(to.z, z), z, 'nearest copy');
    const before = {}, after = {};
    ringMap(TUNING.rideHeight, z, before);
    ringMap(TUNING.rideHeight, to.z, after);
    near(after.y, before.y, 'height');
    near(after.z, before.z, 'depth');
    near(Math.hypot(after.y - RING.radius, after.z - cz), RING.radius - TUNING.rideHeight, 'inside the rim');
  }
});

test('the Wheel keeps the landing pad level on every lap and follows the rover away', () => {
  const pad = WORLDS.wheel.pad.z;
  for (const lap of [-1, 0, 1]) {
    const here = pad + lap * RING.length;
    for (const side of [-1, 1]) {
      const out = {};
      ringCentre(here + side * RING.pad[0], pad, out);
      assert.deepEqual(out, { centre: here, flat: RING.craft });
      const away = here + side * RING.pad[1];
      ringCentre(away, pad, out);
      assert.deepEqual(out, { centre: away, flat: RING.flat });
    }
  }
});
