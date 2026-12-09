import * as THREE from 'three';
import { WORLDS, WORLD_LIST, worldAt, type WorldDef } from '../config';
import type { EventBus } from './events';
import type { GameEvents, WorldId, WorldsApi } from '../types';

/** Worlds the visitor has landed on, kept between visits. Not cleared with the records. */
const STORE_KEY = 'outpost.progress.v1';

function readUnlocked(): Set<WorldId> {
  const unlocked = new Set<WorldId>(['moon']);
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    const stored = raw ? (JSON.parse(raw) as { worlds?: unknown }) : null;
    if (stored && Array.isArray(stored.worlds)) {
      for (const id of stored.worlds) if (typeof id === 'string' && id in WORLDS) unlocked.add(id as WorldId);
    }
  } catch {
    // Private mode or a damaged entry: start with the moon alone.
  }
  return unlocked;
}

function writeUnlocked(unlocked: Set<WorldId>): void {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify({ worlds: [...unlocked] }));
  } catch {
    // Nothing to do: the unlock simply lasts for this visit.
  }
}

/**
 * Which world the rover is on, and which is drawn.
 *
 * Every world shares the scene and the physics world, each around its own centre, so being on
 * a world is a fact about where the rover stands. Changing worlds is `enter`: it flips
 * `current`, shows that world's group and announces 'world:change'; the systems that care (the
 * rover's handling, the sky, the map, the audio) follow the event.
 */
export function createWorlds(scene: THREE.Scene, events: EventBus<GameEvents>): WorldsApi {
  const unlocked = readUnlocked();
  const roots = new Map<WorldId, THREE.Group>();
  for (const world of WORLD_LIST) {
    const root = new THREE.Group();
    root.name = `world:${world.id}`;
    // Nothing under a world's group moves it, so its matrix never needs recomputing.
    root.matrixAutoUpdate = false;
    root.visible = world.id === 'moon';
    scene.add(root);
    roots.set(world.id, root);
  }

  let current: WorldDef = WORLDS.moon;
  let shown: WorldId | null = 'moon';

  const show = (id: WorldId | null): void => {
    shown = id;
    for (const [world, root] of roots) root.visible = world === id;
  };

  const api: WorldsApi = {
    get current() {
      return current;
    },
    at: worldAt,
    unlocked: (id) => unlocked.has(id),
    enter(id) {
      const from = current.id;
      if (id === from) {
        // A flight may have hidden everything on the way; arriving where we left shows it again.
        if (shown !== id) show(id);
        return;
      }
      current = WORLDS[id];
      show(id);
      const first = !unlocked.has(id);
      if (first) {
        unlocked.add(id);
        writeUnlocked(unlocked);
      }
      events.emit('world:change', { from, to: id });
      if (first) events.emit('world:unlock', { id });
    },
    root(id) {
      const root = roots.get(id);
      if (!root) throw new Error(`Unknown world: ${id}`);
      return root;
    },
    get shown() {
      return shown;
    },
    show,
    travelling: false,
  };
  return api;
}
