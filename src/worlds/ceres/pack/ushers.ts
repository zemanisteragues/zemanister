/**
 * The Ushers at their posts: the two who stand by each exhibit, and by the workshop (any piece
 * of ground of the pack's own: `Ground` in layout.ts). (The few who wander the open ground
 * between the exhibits are a layer of the world's beings: see pack.ts.)
 *
 * An exhibit stands on a `clear` strip, which the world's fence keeps everything off. That is
 * right for plants and for whoever roams, and wrong for the two whose place it is: asked the
 * world's fence, they would find no free ground to step aside onto and could only jump over
 * the rover. So each exhibit's Ushers ask a keep-off of their own, to which the exhibit's disc
 * is free ground wherever nothing was built on it; outside the disc it is the world's fence.
 */
import type { GameContext } from '../../../types';
import { createKeepOff, type Band, type Beings, type KeepOff, type SpotDef } from '../../../world/life';
import { USHER } from '../../../world/life/beings/peoples';
import type { Fence } from '../../../world/life/fence';
import type { Ground } from './layout';

export { USHER };

/** What stands on an exhibit's ground, as the round footprint the Ushers walk round: x, z, radius. */
export type Footprint = readonly [x: number, z: number, radius: number];

export interface UsherPost {
  /**
   * Where things are done at the exhibit, the ones that should be taken first leading: an
   * Usher starts on a spot of its own. One that something stands on after all is left out.
   */
  spots: readonly SpotDef[];
  footprints: readonly Footprint[];
  seed: number;
}

/** Room an Usher needs to stand somewhere, metres. */
const ROOM = 0.45;

/** The world's fence with one exhibit's disc given back to those who belong on it. */
function ownGround(fence: Fence, place: Ground): KeepOff {
  const world = createKeepOff(fence);
  const inside = (x: number, z: number, margin: number): boolean => Math.hypot(x - place.x, z - place.z) + margin <= place.radius;
  return {
    fence,
    free: (x, z, margin = 0) => inside(x, z, margin) || world.free(x, z, margin),
    open: (x, z, margin = 0) => world.claimGap(x, z) >= margin && (inside(x, z, margin) || world.free(x, z, margin)),
    claimGap: (x, z) => world.claimGap(x, z),
    claim: (x, z, radius) => world.claim(x, z, radius),
    claims: world.claims,
  };
}

/**
 * Two Ushers at an exhibit (one where detail is low), going between its spots. Whoever calls
 * steps the band from the exhibit's own system and disposes of it, so they sleep with their
 * place. Null where the world has no beings, or nowhere for them to stand.
 */
export function standUshers(ctx: GameContext, folk: Beings | null, place: Ground, post: UsherPost): Band | null {
  if (!folk) return null;
  const keepOff = ownGround(folk.fence, place);
  for (const [x, z, radius] of post.footprints) keepOff.claim(x, z, radius);
  const spots = post.spots.filter((spot) => keepOff.open(spot.x, spot.z, ROOM));
  if (spots.length === 0) return null;
  const count = Math.min(spots.length, ctx.quality.settings.detail >= 0.6 ? 2 : 1);
  try {
    return folk.band({ members: [{ species: USHER, count }], keepOff, center: [place.x, place.z], radius: place.radius, spots, seed: post.seed });
  } catch (err) {
    // The world's beings were not given this people: the exhibit stands, with nobody by it.
    console.error(`[zemanister] ${place.site}: its Ushers could not be mustered`, err);
    return null;
  }
}
