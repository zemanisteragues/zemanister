/**
 * Build each pack's real exhibit in an empty scene with flat ground. The browser drive
 * in scripts/exhibits.mjs covers the actual terrain, approach, HUD and audio graph.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import RAPIER from '@dimforge/rapier3d-compat';
import { Scene } from 'three';
import { runnerImport } from 'vite';

const { module: game } = await runnerImport('./tests/stands.mjs', { configFile: false });
const exhibits = {
  mercury: ['camera'], venus: ['buoys'], earth: ['football', 'dumbbell'],
  wheel: ['loop'], mars: ['guitar'], jupiter: ['turntable', 'easel'],
  uranus: ['lens'], neptune: ['globe'], pluto: ['plant', 'lantern'],
};
const tools = { camera: 'album', guitar: 'music', turntable: 'music' };

async function setup(t, world) {
  const scene = new Scene();
  const events = new game.EventBus();
  const physics = await game.Physics.create(scene, events, RAPIER);
  t.after(() => physics.world.free());
  const interactions = new game.Interactions();
  const ctx = {
    scene, physics, events, interactions, rapier: physics.rapier,
    quality: { settings: { detail: 1 } }, reducedMotion: false,
    state: { started: true, zone: null }, rover: { position: { x: 0, y: 1, z: 0 } },
    terrain: { heightAt: () => 0 }, worlds: { current: { zones: [] } }, activities: { current: null },
  };
  interactions.attach(ctx);
  const port = { world, pad: { x: 12, z: -30 }, blocked: () => null };
  const boards = { cards: game.chapterCards(game.CONTENT, world), spots: [] };
  return { ctx, port, boards };
}

function assertRemoved({ scene, physics, interactions }) {
  assert.equal(scene.children.length, 0, 'art or pads still attached');
  assert.equal(physics.world.colliders.len(), 0, 'colliders still active');
  assert.equal(interactions.all.length, 0, 'prompts still registered');
  assert.equal(interactions.focused, null, 'focus held after disposal');
}

for (const [world, sounds] of Object.entries(exhibits)) {
  test(world + ' exhibits are solid, open the chapter and leave a clean site', async t => {
    const { ctx, port, boards } = await setup(t, world);
    const { scene, physics, interactions, events, rapier } = ctx;
    const chapters = [];
    const opened = [];
    events.on('ui:chapter', ({ world }) => chapters.push(world));
    events.on('ui:tool', tool => opened.push(tool));
    const stand = world === 'mars' ? game.mars(ctx, boards) : game[world](ctx, port, boards);
    assert.deepEqual(interactions.all.map(item => item.inspectSound).sort(), [...sounds].sort());
    let meshes = 0;
    scene.traverseVisible(node => { if (node.isMesh) meshes++; });
    assert.ok(meshes > 0 && meshes <= 8, 'unexpected visible mesh count ' + meshes);

    physics.world.step();
    for (const item of interactions.all) {
      const { inspectSound: sound, position: { x, z } } = item;
      const solid = physics.world.intersectionWithShape(
        { x, y: 0.75, z }, { x: 0, y: 0, z: 0, w: 1 }, new rapier.Cylinder(0.65, 1),
      );
      assert.ok(solid && !solid.isSensor() && !solid.parent(), sound + ' needs a fixed obstacle at the pad');
      Object.assign(ctx.rover.position, { x: x + 2.5, z });
      interactions.update();
      assert.equal(interactions.focused, item);
      assert.equal(stand.debug.focused, sound);
      assert.equal(item.prompt, 'Inspect');
      assert.ok(boards.cards.some(card => card.body === item.card.body && card.title === item.card.title));
      if (tools[sound]) {
        const before = chapters.length;
        item.secondary.activate();
        assert.deepEqual(opened.splice(0), [{ id: tools[sound], detail: sound }]);
        assert.equal(chapters.length, before);
      }
      events.emit('action:interact');
      assert.equal(stand.debug.inspected, chapters.length);
    }
    assert.deepEqual(chapters, sounds.map(() => world));
    stand.dispose();
    assertRemoved(ctx);
    assert.equal(stand.debug.focused, null);
    events.emit('action:interact');
    assert.equal(chapters.length, sounds.length);
  });
}

test('a blocked site or a chapter pad in the way leaves no invisible obstacle or prompt', async t => {
  const { ctx, port, boards } = await setup(t, 'mercury');
  const warnings = t.mock.method(console, 'warn', () => {});
  port.blocked = (x, z) => {
    boards.spots.push({ x: x + 10, z, pad: { x, z } });
    return 'uneven ground';
  };
  for (const reason of [/uneven ground/, /too close/]) {
    const stand = game.mercury(ctx, port, boards);
    assert.match(warnings.mock.calls.at(-1).arguments[0], reason);
    assert.equal(stand.debug.spots.length, 0);
    assert.equal(ctx.interactions.all.length, 0);
    assert.equal(ctx.physics.world.colliders.len(), 0);
    stand.dispose();
    assertRemoved(ctx);
    port.blocked = () => null;
  }
});
