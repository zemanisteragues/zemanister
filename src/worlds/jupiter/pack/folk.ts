/**
 * Gasfarers away from their moorings: the few at the port, on the Eye Balcony and on the west
 * deck.
 *
 * The kit's roamers look for open ground, and a world of decks has none that the fence lets
 * through (every floor is a zone's disc, a bridge, the stomp's floor or a narrow rim). So
 * these are bands stood by hand, each with a place of its own to keep to and its own word on
 * where there is room: the deck under them, less what the place has built.
 */
import type { GameContext } from '../../../types';
import { onDeck } from '../../../world/dress';
import type { Band, Beings, KeepOff, SpotDef } from '../../../world/life';
import type { Fence } from '../../../world/life/fence';
import { GASFARER } from './people';

/**
 * Where the beings of a place on a deck may stand and step aside to: anywhere with deck under
 * it and a metre to the edge, except where `taken` says no and round what was claimed.
 */
export function deckKeepOff(ctx: GameContext, fence: Fence, taken?: (x: number, z: number, margin: number) => boolean): KeepOff {
  const claims: number[] = [];
  const claimGap = (x: number, z: number): number => {
    let nearest = Infinity;
    for (let i = 0; i < claims.length; i += 3) {
      const gap = Math.hypot(x - claims[i], z - claims[i + 1]) - claims[i + 2];
      if (gap < nearest) nearest = gap;
    }
    return nearest;
  };
  const free = (x: number, z: number, margin = 0): boolean => onDeck(ctx, x, z, margin + 1) && !(taken?.(x, z, margin) ?? false);
  return {
    fence,
    free,
    open: (x, z, margin = 0) => claimGap(x, z) >= margin && free(x, z, margin),
    claimGap,
    claim(x, z, radius) {
      claims.push(x, z, radius);
    },
    claims,
  };
}

export interface Muster {
  /** How many at full detail; three quarters and half of that lower down, never fewer than one. */
  count: number;
  center: readonly [number, number];
  radius: number;
  spots: readonly SpotDef[];
  seed: number;
  keepOff: KeepOff;
  faceAt?: readonly [number, number];
}

/** A band of Gasfarers for a place, or null where the world's beings could not be built. Its owner steps and disposes it. */
export function muster(ctx: GameContext, folk: Beings | null, spec: Muster): Band | null {
  if (!folk) return null;
  const detail = ctx.quality.settings.detail;
  const share = detail >= 0.9 ? 1 : detail >= 0.6 ? 0.75 : 0.5;
  try {
    return folk.band({
      members: [{ species: GASFARER, count: Math.max(1, Math.round(spec.count * share)) }],
      center: spec.center,
      radius: spec.radius,
      spots: spec.spots.filter((spot) => spec.keepOff.open(spot.x, spot.z, 0.4)),
      seed: spec.seed,
      keepOff: spec.keepOff,
      faceAt: spec.faceAt,
    });
  } catch (err) {
    // A place stands without its people rather than not at all.
    console.error('[zemanister] jupiter: a band of Gasfarers could not be mustered', err);
    return null;
  }
}
