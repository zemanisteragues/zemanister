// Load the same world tables as the game's boot validator before importing the terrain.
import '../../src/worlds/check.ts';
import { Group, PerspectiveCamera, Scene } from 'three';
import { CONFIG } from '../../src/config.ts';
import { loadEngine } from '../../src/core/boot.ts';
import { EventBus } from '../../src/core/events.ts';
import { Physics } from '../../src/core/physics.ts';
import { createWorlds } from '../../src/core/worlds.ts';
import { createTerrain, prepareHomeTerrain } from '../../src/world/terrain.ts';
import { clearFresh } from '../../src/world/terrain/fresh.ts';
import { createRover } from '../../src/vehicle/rover.ts';

export { CONFIG, NO_GROUND, WORLDS, zoneById } from '../../src/config.ts';
export { TUNING } from '../../src/vehicle/tuning.ts';
export { FRESH } from '../../src/contract/meteors.ts';

// Mirror the launcher. Resolve the dynamic import while Vite's module runner is open.
export const engine = await loadEngine();

/** Real game modules with GPU calls and the browser's frame scheduler replaced. */
export async function simulation(t, { rover = false } = {}) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const values = new Map();
  const browser = Object.assign(new EventTarget(), {
    performance,
    location: new URL('https://example.org/'),
    localStorage: {
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: key => values.delete(key),
    },
  });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: browser });
  let ctx;
  t.after(() => {
    try {
      ctx?.rover?.dispose();
      ctx?.terrain?.dispose();
      ctx?.physics.world.free();
    } finally {
      if (previous) Object.defineProperty(globalThis, 'window', previous);
      else delete globalThis.window;
    }
  });
  // The in-memory meteor store normally lives for the whole tab, including world reloads.
  clearFresh();
  const scene = new Scene();
  const events = new EventBus();
  const worlds = createWorlds(scene, events, browser.location.searchParams);
  const uploads = [];
  const renderer = {
    capabilities: { getMaxAnisotropy: () => 1 },
    initTexture(texture) { uploads.push({ texture, colliders: physics.world.colliders.len() }); },
    async compileAsync() {},
  };
  const [physics, boot] = await Promise.all([Physics.create(scene, events), prepareHomeTerrain(renderer)]);
  ctx = {
    scene, events, worlds, renderer, physics, rapier: physics.rapier,
    camera: new PerspectiveCamera(),
    quality: { settings: { tier: 'low', detail: 1 } },
    stream: { async breath() {} },
    input: { state: { throttle: 0, steer: 0, brake: false, boost: false, hop: false } },
    activities: { current: null },
    interactions: { focused: null },
    state: { paused: false, zone: null },
  };
  const before = { colliders: physics.world.colliders.len(), uploads: uploads.length, parent: boot.prepared.surface.object.parent };
  ctx.terrain = createTerrain(ctx, boot);
  physics.setGround(ctx.terrain.heightAt);
  physics.setRoots(worlds.root);
  if (rover) ctx.rover = createRover(ctx);
  const dt = CONFIG.physics.fixedDt;
  function advance(steps = 1) {
    for (let i = 0; i < steps; i++) {
      ctx.terrain.fixedUpdate(dt);
      ctx.rover?.fixedUpdate(dt);
      physics.step(dt);
    }
    physics.sync(1);
    ctx.rover?.update(dt);
  }
  function ray(x, z, exclude) {
    return physics.castRay({ x, y: 50, z }, { x: 0, y: -1, z: 0 }, 150, exclude);
  }
  function ball(x, z, lift = 0.5, options) {
    const group = new Group();
    group.position.set(x, ctx.terrain.heightAt(x, z) + lift, z);
    return physics.addDynamic(group, ctx.rapier.ColliderDesc.ball(0.5), options);
  }
  return { ...ctx, before, boot, uploads, advance, ray, ball };
}
