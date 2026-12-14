/**
 * Mars's chapter about the owner ("what is next"), stood at Touchdown Base with the kit's
 * boards: a title board and one board per card, each with its pad.
 *
 * WHERE. The base was planned round the lines a rover takes (base/layout.ts): the lane from
 * the ramp to the spawn, the lines to the three roads, the canyon run's finish and its
 * run-off. The one pocket of level ground those leave free near the lane is the yard in front
 * of the habitat, south of the arrivals board: the boards stand there in a row with their
 * backs to the habitat and face east, towards the lane. From the spawn they are on the left,
 * beside the records; the pads lie on the lane's side of them, far enough from the lane that
 * a card does not come up on somebody driving past.
 */
import type { GameContext, System } from '../../../types';
import { makeChapterBoards } from '../../../world/dress';
import { CX, CZ, blockedBy } from '../../../world/mars/base/layout';

/** Where the reader stands, metres (east, south) of the disc centre, and how far in front of them the boards are. */
const READER = { east: -7.9, south: 19.3 } as const;
const BOARDS_OUT = 5.2;
/** The reader looks west. */
const HEADING = Math.PI / 2;

export function createMarsChapter(ctx: GameContext): System {
  const boards = makeChapterBoards(ctx, 'mars', {
    at: { x: CX + READER.east, z: CZ + READER.south },
    heading: HEADING,
    layout: 'row',
    radius: BOARDS_OUT,
  });
  // Said out loud if the base's plan ever moves under them: a board in a run-off is a wall in a race.
  for (const spot of boards.spots) {
    const why = blockedBy(spot.x, spot.z, 0.6) ?? blockedBy(spot.pad.x, spot.pad.z, 1.2);
    if (why) console.warn(`[zemanister] mars: a chapter board at (${spot.x.toFixed(1)}, ${spot.z.toFixed(1)}) stands in "${why}" of Touchdown Base`);
  }
  return {
    update: (dt, elapsed) => boards.update(dt, elapsed),
    dispose: () => boards.dispose(),
  };
}
