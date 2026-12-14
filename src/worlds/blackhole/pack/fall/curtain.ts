/**
 * The interface's curtain as the fall uses it ('cine:fade', which works outside a cinematic):
 * black for the moment the rover is moved, white for the storm's flashes and for the last
 * one. The fall is no cinematic, so nothing lifts a curtain for it: whoever draws one here
 * lifts it again, and hole.ts lifts whatever is left when the fall ends, by any way out.
 *
 * It is one curtain, and others use it: a quick trip from the map draws it and lifts it
 * itself. While one is behind its curtain (or a cinematic has begun) nothing is said to the
 * interface from here; what the fall had drawn is remembered, and `redraw` puts it back if
 * the trip stayed where it was.
 *
 * The interface fades by the wall clock and the fall runs on the game's. So what is drawn here
 * stays drawn through a pause until the fall's clock lifts it; descent.ts lets its flashes go
 * at once when the game is paused (a white picture behind the pause menu helps nobody).
 */
import type { GameContext, GameEvents } from '../../../../types';

export type CurtainColor = 'black' | 'white';

export interface Curtain {
  /** The fall has it drawn, or on its way there. */
  readonly drawn: boolean;
  /** Bring it to `opacity` (0 … 1) over `seconds`; black unless said. */
  draw(opacity: number, seconds: number, color?: CurtainColor): void;
  /** Lift it over `seconds`, in the colour it was drawn in. Nothing happens if the fall has none drawn. */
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
  const taken = (): boolean => ctx.state.cinematic || ctx.state.transit;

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
