/**
 * The dress kit: what a world's pack dresses its world with, in one style.
 *
 *   dressWorld          road furniture, rim markers and a streamed rock field, from the world's data   (dress.ts)
 *   createRockField     the rock field by itself, for a pack that lays its own roads                    (rocks.ts)
 *   makePort            the standard pad every world's rocket stands on                                 (port.ts)
 *   makeChapterBoards   the boards the world's chapter about the owner is read on                       (boards.ts)
 *   makeCardBoards      the same for any list of cards
 *   deck pieces         railing, kerb, deck lamp, bollard, gangway, mooring post, edge light, wind sock (deck.ts)
 *   parkKit             the kit's programs, parked under a world's group for the loader to compile      (swatch.ts)
 *
 * and from the kit itself: `rockTones(world)` (this world's rock colours, for `makeRock` and
 * `makeBoulders`) and `scatterClaims(world)` (where the scatter stands: for a look-up by hand
 * on a dressed world, whose plant fence is `Dressing.lifeFence()`).
 */
export { dressWorld, type DressCensus, type DressSpec, type Dressing, type RoadDressing } from './dress';
export { createRockField, type RockField, type RockFieldSpec, type RockStats } from './rocks';
export { makePort, type PadMode, type Port, type PortOptions, type PortSpot } from './port';
export { chapterBoardCards, chapterPrompt, makeCardBoards, makeChapterBoards, type CardBoardOptions, type CardBoards, type ChapterBoardOptions } from './boards';
export {
  deckRim,
  makeBollard,
  makeDeckLamp,
  makeEdgeLight,
  makeGangway,
  makeKerb,
  makeMooringPost,
  makeRailing,
  makeTether,
  makeWindSock,
  onDeck,
  type DeckRimOptions,
  type WindSock,
} from './deck';
export { parkKit, type KitSwatch } from './swatch';
export { rockTones, type RockTones } from '../props';
export { scatterClaims } from '../scatter/shared';
export type { RimMarkerOptions } from '../scatter/markers';
