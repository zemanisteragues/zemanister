/**
 * The lightness of Pluto, where the feel data ends (see AIR in feel.ts): two pushes on the
 * rover, both through its push API and neither ever on its body.
 *
 *   the glide   in the air the rover keeps, along its nose, the speed it had while its wheels
 *               or a plume still had it: steering in the air bends the path and costs nothing
 *   the slide   on the heart's ice a rolling rover is carried on a little further
 */
import type { GameContext, RoverPush, System } from '../../../types';
import { AIR } from '../feel';
import type { Geysers } from './geysers';

const WORLD = 'pluto';

export function createAir(ctx: GameContext, geysers: Geysers | null): System {
  /** The speed the glide keeps: forwards or backwards, as the rover was going. */
  let cruise = 0;
  /** The rover stands on the ice (asked once a step, not once a sample). */
  let onIce = false;

  const glide: RoverPush = {
    world: WORLD,
    // Felt only with the wheels off the ground.
    grounded: 0,
    sample(_p, v, out) {
      if (cruise === 0 || (geysers !== null && geysers.holding >= 0)) return;
      const f = ctx.rover.forward;
      const flat = Math.hypot(f.x, f.z);
      if (flat < 1e-3) return;
      const fx = f.x / flat;
      const fz = f.z / flat;
      const short = cruise - (v.x * fx + v.z * fz);
      // Only ever towards the speed it had: never a brake, never past it.
      if (cruise > 0 ? short <= 0 : short >= 0) return;
      out.x += AIR.glide * short * fx;
      out.z += AIR.glide * short * fz;
    },
  };

  const slide: RoverPush = {
    world: WORLD,
    sample(_p, v, out) {
      if (!onIce) return;
      const speed = Math.hypot(v.x, v.z);
      if (speed < AIR.slideFrom) return;
      out.x += (AIR.slide * v.x) / speed;
      out.z += (AIR.slide * v.z) / speed;
    },
  };

  const handles = [ctx.rover.addPush(glide), ctx.rover.addPush(slide)];

  return {
    fixedUpdate() {
      const rover = ctx.rover;
      const held = geysers !== null && geysers.holding >= 0;
      if (rover.grounded || held) {
        const f = rover.forward;
        const v = rover.velocity;
        const speed = Math.hypot(v.x, v.z);
        cruise = v.x * f.x + v.z * f.z < 0 ? -speed : speed;
      }
      onIce = rover.grounded && ctx.terrain.surfaceAt(rover.position.x, rover.position.z) === 'ice';
    },
    dispose() {
      for (const handle of handles) handle.remove();
    },
  };
}
