/**
 * Open space between the worlds: what a trip sees once it leaves the ground. `createSpace`
 * makes the one `Space` (contract/space.ts) that the two ships' trips and the rover's own
 * flight both stage through.
 *
 * FOUR PARTS, one file each:
 *   handover.ts  `sink` and `above`: the world under a ship leaves in the picture, the world
 *                under a flying rover stays; at the swap height the ground gives way to the
 *                globe. It chooses the world on show, blends the look, thins the dressing.
 *   globes.ts    every world as a body of the sky, and how each gets from where it hangs to
 *                where it is wanted: `hang`, `where`, `field`, `drop`, and the sky's own bodies
 *                taken over on the spot.
 *   convoy.ts    the near train past a ship.
 *   veil.ts      the glow over the change from ground to globe.
 *
 * WHY ONE OWNER. A world from above is something the game never drew before: its places are
 * built round the rover, its sky's bodies fade with its look and hang where the light suits
 * them. So the hand-over of ground and globe, the change of the sky on the spot and the choice
 * of the world on show have one caller, here, for ship and rover alike: three packages each
 * leaving it to the others is how a world ends up drawn twice, or not at all.
 *
 * RULES IT KEEPS.
 *  - No cut-scene is made here: nothing is hidden, held or locked, and the only thing said to
 *    the interface is the glow ('cine:fade').
 *  - During a trip only `sink` and `above` choose the world on show; `close` leaves
 *    `ctx.worlds.shown` as it finds it (whoever ends the trip shows the world the rover is on).
 *  - `close` gives everything back by any way out and never throws: each step is tried by
 *    itself. After it nothing of this module is in the scene, no listener is left, every
 *    world's group is at its own place and SUNK is zero. So it is its own disposal: whoever
 *    disposes the flight closes the space.
 *  - Before `open` and after `close` every call is harmless: `sink` and `above` move nothing
 *    and say what is on show, the rest do nothing.
 *  - `ctx.worlds.travelling` is set by `open` and cleared by `close`: the sky leaves the look
 *    to this module for exactly that long, and settles on the rover's world after.
 *  - Nothing is built by `createSpace` itself (it runs inside the flight's install, before
 *    the rover, the rig and the audio exist): globes on first need, the convoy when a ship
 *    leaves or comes down on one of its two worlds (a pass follows), or with the first pass
 *    asked for. Nothing is allocated per frame.
 *  - A game that is paused does not run the glow's clock, so the glow is let go when it pauses.
 *
 * DEBUG: `debug`, a `SpaceDebug`, shown by the flight as
 * `window.__zemanister.systems.flight.debug.space`: `on`; the hand-over's `world`, `altitude`,
 * `ground`, `blend`; `veil` (how much glow is up); `globes` (a new list at every read: each
 * with its bearing, elevation, radius, whether it shows, where it stands and the degrees it
 * moved last frame); `convoy` (its run, or null); `moved` (world groups off their own place);
 * `sunk` (SUNK as it stands) and `share` (of the dressing drawn).
 */
import { SUNK } from '../../contract/space';
import type { GameContext, Space, SpaceDebug } from '../../types';
import { makeConvoy } from './convoy';
import { makeGlobes } from './globes';
import { makeHandover } from './handover';
import { makeVeil } from './veil';

export function createSpace(ctx: GameContext): Space {
  const veil = makeVeil(ctx);
  const globes = makeGlobes(ctx);
  const passing = makeConvoy(ctx);
  const handover = makeHandover(ctx, globes, veil);
  let on = false;
  /** What `open` began to listen to. */
  const offs: (() => void)[] = [];
  const sunk = { x: 0, y: 0, z: 0 };

  /** One step of `close`: whatever goes wrong in it, the steps after it still run. */
  const attempt = (what: string, step: () => void): void => {
    try {
      step();
    } catch (err) {
      console.error(`[zemanister] space: could not ${what}`, err);
    }
  };

  const debug: SpaceDebug = {
    get on() {
      return on;
    },
    get world() {
      return handover.world;
    },
    get altitude() {
      return handover.altitude;
    },
    get ground() {
      return handover.ground;
    },
    get blend() {
      return handover.blend;
    },
    get veil() {
      return veil.level;
    },
    get globes() {
      return globes.describe();
    },
    get convoy() {
      return passing.run;
    },
    get moved() {
      return handover.moved;
    },
    get sunk() {
      sunk.x = SUNK[0];
      sunk.y = SUNK[1];
      sunk.z = SUNK[2];
      return sunk;
    },
    get share() {
      return handover.share;
    },
  };

  return {
    open() {
      if (on) return;
      on = true;
      ctx.worlds.travelling = true;
      offs.push(
        // The interface fades the glow by the wall clock: one that is up is let go, not left over the pause menu.
        ctx.events.on('pause', ({ paused }) => {
          if (paused) veil.lift();
        }),
        // Somebody else draws the curtain while a glow is up: it is theirs from there.
        ctx.events.on('cine:fade', (sent) => veil.heard(sent)),
        // A ship carried with the rover in it takes the convoy's line along (a lift's platform does not).
        ctx.events.on('rover:shift', ({ dx, dy, dz, by }) => {
          if (by === 'carry') passing.shift(dx, dy, dz);
        }),
      );
    },

    close() {
      attempt('put the world back where it stands', () => handover.close());
      attempt('give the globes back', () => globes.drop());
      attempt('put the convoy away', () => passing.dispose());
      attempt('lift the glow', () => veil.lift());
      attempt('stop listening', () => {
        for (let i = 0; i < offs.length; i++) offs[i]();
        offs.length = 0;
      });
      on = false;
      ctx.worlds.travelling = false;
    },

    get on() {
      return on;
    },

    sink(world, altitude, way, offX, offZ) {
      if (!on) return ctx.worlds.shown === world;
      passing.sight(world);
      return handover.sink(world, altitude, way, offX, offZ);
    },

    above(world, way) {
      if (!on) return world !== null && ctx.worlds.shown === world;
      return handover.above(world, way);
    },

    surge: handover.surge,

    hang(world, bearing, elevation, radius, open) {
      if (!on) return;
      globes.hang(world, bearing, elevation, radius, open);
    },

    where: (world, out) => globes.where(world, out),

    field(keep, over, k) {
      if (on) globes.field(keep, over, k);
    },

    drop(world) {
      globes.drop(world);
    },

    convoy(run) {
      if (on) passing.set(run);
    },

    update(dt) {
      if (!on) return;
      handover.update(dt);
      globes.update(dt);
      passing.update();
      veil.update(dt);
    },

    debug,
  };
}
