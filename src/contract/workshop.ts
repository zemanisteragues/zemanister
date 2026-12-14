/**
 * The workshop on Ceres (src/worlds/ceres/pack/workshop.ts), as far as anyone outside its own
 * files must know it: the place where the visitor throws switches to see how this site is
 * built. A leaf: type imports only.
 *
 * WHY A LEAF. Two places point at the workshop and may not import a pack's own files: the
 * Moon's bay of this very project (src/world/zones/projects.ts), which offers the trip there,
 * and the stand of the same project in Ceres's yard (src/worlds/ceres/pack/yard.ts), which
 * names it. Both find the project by `project`, the place by `zone`, and leave word in
 * `WORKSHOP_CALL`.
 *
 * WHERE IT STANDS is its own number (`at`), so that the pack's layout does not wait for the
 * world's places to name the spot: metres east and south of Ceres's centre. The world's data
 * (src/worlds/ceres/places.ts) makes its road and its bare ground from the same two numbers.
 */
import type { ZoneId } from './ids';

export const WORKSHOP = {
  /** The content's project that this site itself is (`content.projects`): its card is on the gate board. */
  project: 'zemanister',
  /** The place a quick trip to the workshop ends at: Ceres's landing place. */
  zone: 'commons' as ZoneId,
  /** Its site, and the name its one system is installed under. */
  site: 'ceres:workshop',
  /** The walk that leads to it out of the Commons. */
  road: 'commons-workshop',
  /** Where what the visitor has tried is kept between visits. */
  key: 'zemanister.workshop.v1',
  /** Its middle, metres east and south of Ceres's centre: 44 m east of the spawn, its 13 m of ground ending 1.4 m short of where the edge begins to level. */
  at: [44, 78],
} as const;

/** The six switches. 'post' is the glow: the post chain stood aside. */
export type LeverId = 'wire' | 'shapes' | 'meter' | 'bend' | 'cells' | 'post';

/**
 * A visitor asked for the workshop from another world and has not been pointed to it yet.
 * WRITTEN by the Moon's bay (set as it asks for the trip, cleared if the trip is refused or its
 * load fails), READ AND CLEARED by the workshop's own system once the rover is free on Ceres.
 * State in a leaf, as `ROLL` in src/contract/ring.ts is: one flag, and nothing else here moves.
 */
export const WORKSHOP_CALL = { due: false };
