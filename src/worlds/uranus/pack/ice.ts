/**
 * Ice and rubber: where the tyres hold on Uranus.
 *
 * The world's `feel` is the ice. Rubber is the port's disc (the grip mat, 'pad' to the
 * terrain) and the walkway from it to the push-off of the curling sheet ('road'): there the
 * rover is given three times the grip, every fixed step, as the rover asks for it. A stone
 * on the sheet has its own, much smaller grip: whoever throws it says so through `stone`.
 *
 * The world's wind (its bed has one) rises a little with the rover's own speed: on ice the
 * whistle is how fast you are going. Fed from here because a place's system sleeps.
 */
import type { AudioSystem, GameContext, System } from '../../../types';
import { WORLD } from './tones';

/** Grip on rubber against the ice, and the grip of a stone on the sheet (the least the rover allows). */
const RUBBER_GRIP = 3;
const STONE_GRIP = 0.2;

export interface Ice extends System {
  /** The rover is a curling stone right now: its tyres are given next to nothing. */
  stone: boolean;
  /** The tyres' grip as last set: 1 on ice, 3 on rubber. For checks. */
  readonly grip: number;
}

export function createIce(ctx: GameContext): Ice {
  let grip = 1;
  /** Reused every frame: the wind's steering. */
  const whistle = { tone: 0 };
  const ice: Ice = {
    stone: false,
    get grip() {
      return grip;
    },
    fixedUpdate() {
      const p = ctx.rover.position;
      const kind = ctx.terrain.surfaceAt(p.x, p.z);
      grip = ice.stone ? STONE_GRIP : kind === 'pad' || kind === 'road' ? RUBBER_GRIP : 1;
      ctx.rover.setGrip(grip);
    },
    update() {
      if (ctx.worlds.current.id !== WORLD || ctx.rover.stowed) return;
      const v = ctx.rover.velocity;
      const pace = Math.min(1, Math.hypot(v.x, v.z) / 20);
      if (pace <= 0.05) return;
      whistle.tone = pace;
      // (The audio is installed after the worlds' systems and may have failed to start.)
      (ctx.audio as AudioSystem | undefined)?.loop('wind', 0.45 * pace, whistle);
    },
    dispose() {
      ice.stone = false;
    },
  };
  return ice;
}
