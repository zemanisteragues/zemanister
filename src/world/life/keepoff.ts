/**
 * Where the beings of one place may stand and walk: the world's fence (fence.ts: no zone
 * disc, road, pad apron or `clear` strip, no void, lava, water or steep ground), plus the
 * footprints of what was built in the place itself, which they walk round.
 *
 * One per place; the fence behind it is the world's, shared with the plants.
 */
import type { Fence } from './fence';

export interface KeepOff {
  readonly fence: Fence;
  /**
   * True where something of radius `margin` may stand at (x, z), the settlement's own disc
   * included. Cheap enough to ask a few times a frame; allocates nothing.
   */
  free(x: number, z: number, margin?: number): boolean;
  /** `free`, and clear of every claimed footprint as well. */
  open(x: number, z: number, margin?: number): boolean;
  /** Metres from (x, z) to the nearest claimed footprint's edge; negative inside one. */
  claimGap(x: number, z: number): number;
  /** Reserve a round footprint (a dwelling, a piece of furniture). */
  claim(x: number, z: number, radius: number): void;
  /** The claimed footprints, as x, z, radius triples in one flat list. */
  readonly claims: readonly number[];
}

export function createKeepOff(fence: Fence): KeepOff {
  const claims: number[] = [];

  function claimGap(x: number, z: number): number {
    let nearest = Infinity;
    for (let i = 0; i < claims.length; i += 3) {
      const gap = Math.hypot(x - claims[i], z - claims[i + 1]) - claims[i + 2];
      if (gap < nearest) nearest = gap;
    }
    return nearest;
  }

  return {
    fence,
    free: (x, z, margin = 0) => fence.clear(x, z, margin, true),
    open: (x, z, margin = 0) => claimGap(x, z) >= margin && fence.clear(x, z, margin, true),
    claimGap,
    claim(x, z, radius) {
      claims.push(x, z, radius);
    },
    claims,
  };
}
