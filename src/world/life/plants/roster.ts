/**
 * Who holds each world's plants: one entry a world, written by `createPlants` (layers.ts) when
 * a pack makes its plants and taken out again when they are disposed of.
 *
 * WHY. What a visitor plants (src/world/mark.ts) is stood among a world's own plants after the
 * fact, by a system that belongs to no world and is made at boot, before most packs exist. The
 * packs install their plants under names of their own and hand them to nobody; this is where
 * that system finds them, and hears of a world's plants the moment they are made.
 *
 * RULES. A type-only import of the layers: no cycle at run time, nothing of three.js. One set
 * of plants a world (a second `enrol` for a world replaces the first, and the first one's
 * removal then does nothing). A listener that throws is logged and the rest are still told.
 * Plants made with `plantLayers` alone (the lab's) are not enrolled: nothing is stood by hand
 * among them.
 *
 * DEBUG: none of its own. `window.__zemanister.systems.mark.debug.state` says whether the world
 * on show has plants to stand among (`why` reads 'no-plants' where it has none).
 */
import type { WorldId } from '../../../types';
import type { PlantLayers } from './layers';

type Listener = (world: WorldId, plants: PlantLayers | null) => void;

const held = new Map<WorldId, PlantLayers>();
const listeners = new Set<Listener>();

function tell(world: WorldId, plants: PlantLayers | null): void {
  for (const listener of [...listeners]) {
    try {
      listener(world, plants);
    } catch (err) {
      console.error('[zemanister] a listener to the plants roster threw', err);
    }
  }
}

/** A world's plants exist from now on. Returns their removal, for their `dispose`. */
export function enrol(plants: PlantLayers): () => void {
  held.set(plants.world, plants);
  tell(plants.world, plants);
  return () => {
    if (held.get(plants.world) !== plants) return;
    held.delete(plants.world);
    tell(plants.world, null);
  };
}

/** The plants of a world, where its pack has made them; null before that and after they are gone. */
export function plantsOf(world: WorldId): PlantLayers | null {
  return held.get(world) ?? null;
}

/** Called when a world's plants are made (`plants`) and when they are disposed of (null). Returns its removal. */
export function onPlants(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
