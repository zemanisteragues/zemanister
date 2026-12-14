/**
 * The interface's curtain as the wormhole uses it ('cine:fade', which works outside a
 * cinematic): white for the way in and for the last flash before the hand-over (black, and
 * cut, with reduced motion). A passage is no cinematic, so nothing lifts a curtain for it:
 * whoever draws one here lifts it again, and src/world/wormhole.ts lifts whatever is left when
 * the passage ends, by any way out.
 *
 * A COPY of src/worlds/blackhole/pack/fall/curtain.ts (the shared module imports no pack),
 * with one difference: this one also yields while a flight has the rover.
 *
 * WHY IT YIELDS. It is one curtain, and others use it: a quick trip from the map draws it and
 * lifts it itself, a cinematic's director has it, and so has a flight from the moment the
 * rover is taken for one (`ctx.flight.busy`). While one of them has it nothing is said to the
 * interface from here; what the passage had drawn is remembered, and `redraw` puts it back if
 * a quick trip stayed where it was.
 *
 * RULES. Never drawn to 0.99 or more by this module (the interface takes that for a curtain
 * fully drawn and writes "Approaching" on it). One order object, written to and sent: nothing
 * is allocated per call. The interface fades by the wall clock and the passage runs on the
 * game's: what is drawn here stays drawn through a pause unless the owner lets it go.
 *
 * DEBUG: none of its own. What it sends is heard as 'cine:fade' (scripts/wormhole.mjs listens).
 */
import type { GameContext, GameEvents } from '../../types';

export type CurtainColor = 'black' | 'white';

export interface Curtain {
  /** The passage has it drawn, or on its way there. */
  readonly drawn: boolean;
  /** Bring it to `opacity` (0 … 1) over `seconds`; black unless said. */
  draw(opacity: number, seconds: number, color?: CurtainColor): void;
  /** Lift it over `seconds`, in the colour it was drawn in. Nothing happens if the passage has none drawn. */
  lift(seconds: number): void;
  /** Draw it again as it was last drawn, at once: after somebody else has had it and lifted it. */
  redraw(): void;
}

export function makeCurtain(ctx: GameContext): Curtain {
  /** One order, written to and sent: the interface reads it there and then. */
  const order: GameEvents['cine:fade'] & { color: CurtainColor } = { opacity: 0, seconds: 0, color: 'black' };
  let drawn = false;
  let level = 0;
  let tint: CurtainColor = 'black';

  /** Somebody else has the curtain now, and lifts it themselves. */
  const taken = (): boolean => ctx.state.cinematic || ctx.state.transit || ctx.flight?.busy === true;

  const send = (opacity: number, seconds: number): void => {
    order.opacity = opacity;
    order.seconds = seconds;
    order.color = tint;
    ctx.events.emit('cine:fade', order);
  };

  return {
    get drawn() {
      return drawn;
    },
    draw(opacity, seconds, color = 'black') {
      drawn = true;
      level = opacity;
      tint = color;
      if (!taken()) send(opacity, seconds);
    },
    lift(seconds) {
      if (!drawn) return;
      drawn = false;
      if (!taken()) send(0, seconds);
    },
    redraw() {
      if (drawn && !taken()) send(level, 0);
    },
  };
}
