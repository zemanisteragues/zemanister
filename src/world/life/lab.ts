/**
 * Review aid (?lifelab=1): the shared plants and beings on the moon, to look at and drive
 * through. The plants' half is a planted patch (plants/lab.ts); the beings' half is a parade
 * of every world's people and the moon's own settlement of Burrowers (beings/lab.ts).
 *
 *   const lab = window.__zemanister.systems.lifelab;
 *   lab.beings.parade                      // where the row of peoples stands
 *   lab.beings.settlement.center           // where the burrows are
 */
import type { GameContext, System } from '../../types';
import { createBeingsLab, type BeingsLab } from './beings/lab';
import { createPlantLab } from './plants/lab';

export interface LifeLab extends System {
  readonly plants: System;
  /** Null if the beings' half failed to build (logged). */
  readonly beings: BeingsLab | null;
}

export async function createLifeLab(ctx: GameContext): Promise<LifeLab> {
  const plants = createPlantLab(ctx);
  let beings: BeingsLab | null = null;
  try {
    beings = await createBeingsLab(ctx);
  } catch (err) {
    // One half failing must not take the other with it.
    console.error('[zemanister] lifelab: the beings failed to build', err);
  }
  return {
    plants,
    beings,
    update(dt, elapsed) {
      plants.update?.(dt, elapsed);
      beings?.update?.(dt, elapsed);
    },
    fixedUpdate(dt) {
      plants.fixedUpdate?.(dt);
      beings?.fixedUpdate?.(dt);
    },
    dispose() {
      beings?.dispose?.();
      plants.dispose?.();
    },
  };
}
