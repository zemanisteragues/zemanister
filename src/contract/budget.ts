/**
 * What a frame may cost: draw calls and triangles of a whole frame (every pass), from any
 * ground view, by quality tier. scripts/perf.mjs FAILS a lap on these and keeps a copy by
 * hand (a script cannot import TypeScript): change the two together. The workshop on Ceres
 * shows them beside the live counts. A leaf: type imports only.
 */
import type { WorldId } from './ids';

export interface FrameBudget {
  calls: number;
  triangles: number;
}
type Tier = 'low' | 'medium' | 'high';

export const VIEW_BUDGET: Readonly<Record<Tier, FrameBudget>> = {
  high: { calls: 260, triangles: 700_000 },
  medium: { calls: 180, triangles: 400_000 },
  low: { calls: 130, triangles: 220_000 },
};
/** The Moon was finished before there was a budget: it is held to what it cost then plus what its life may add. */
export const WORLD_BUDGET: Readonly<Partial<Record<WorldId, Readonly<Record<Tier, FrameBudget>>>>> = {
  moon: { high: { calls: 360, triangles: 700_000 }, medium: { calls: 345, triangles: 400_000 }, low: { calls: 235, triangles: 265_000 } },
};
export function viewBudget(world: WorldId, tier: Tier): FrameBudget {
  return WORLD_BUDGET[world]?.[tier] ?? VIEW_BUDGET[tier];
}
