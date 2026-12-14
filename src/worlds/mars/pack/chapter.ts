/**
 * The chapter at Touchdown Base. The arrivals board, the airlock and the greenhouse
 * bound the reading area on three sides. A short arc leaves all four pads on the lane
 * side of the stands, with the title above the cards and room to turn towards the guitar.
 */
import type { GameContext } from '../../../types';
import { makeChapterBoards, type CardBoards } from '../../../world/dress';
import { CX, CZ, blockedBy } from '../../../world/mars/base/layout';

export function createMarsChapter(ctx: GameContext): CardBoards {
  const boards = makeChapterBoards(ctx, 'mars', {
    at: { x: CX - 7.15, z: CZ + 19.08 },
    heading: Math.PI / 2,
    compact: true,
    radius: 6.2,
    spacing: 2.65,
  });
  // Said out loud if the base's plan ever moves under them: a board in a run-off is a wall in a race.
  for (const spot of boards.spots) {
    const why = blockedBy(spot.x, spot.z, 1.2) ?? blockedBy(spot.pad.x, spot.pad.z, 0.8);
    if (why) console.warn(`[zemanister] mars: a chapter board at (${spot.x.toFixed(1)}, ${spot.z.toFixed(1)}) stands in "${why}" of Touchdown Base`);
  }
  return boards;
}
