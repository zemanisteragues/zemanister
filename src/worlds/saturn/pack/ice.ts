/**
 * The ice of the dressing: what the kit's rock field strews on the bands. Chunks of ring ice
 * in the frost's own blue-white, and grit everywhere, which the wheels run over.
 *
 * The chunks are solid, and on a ring every band is the road. So they stand only in two
 * strips well out of the lanes: along the outer side of the main band and along the outer
 * side of the outer band, between the lane and the trees at the very edge. The inner band,
 * twelve metres wide, has none.
 */
import type { RockFieldSpec } from '../../../world/dress';
import { BANDS } from '../ground';
import { radiusOf } from './layout';

/** Where the middle of a chunk may lie, as distances from the planet's centre: [from, to]. */
const STRIPS: readonly (readonly [number, number])[] = [
  [BANDS.main[1] - 7.5, BANDS.main[1] - 4.6],
  // Further out than on the main band: a group is some 6 m across, and with the trees of the
  // inner margin opposite it the lane between them was 1.5 m wider than the rover.
  [BANDS.outer[1] - 5.1, BANDS.outer[1] - 3.1],
];
/** What the field is told in a strip: far enough from anything for its largest group to stand. */
const ROOM = 12;

export function iceField(): RockFieldSpec {
  return {
    tones: { base: '#d3e3f0', dark: '#8fa9c4', dust: '#ffffff' },
    // Per hectare of free ground. High, because the field tries spots all over a cell and the
    // strips are a twentieth of it: about one group of chunks to every 50 m of band comes of it.
    boulders: 60,
    // A band is too narrow for a pile.
    piles: 0,
    pebbles: 240,
    loose: 0,
    size: [0.55, 1.0],
    patchy: 0.4,
    rim: 0,
    // Not a distance but a yes or no: plenty of room inside a strip, none outside it.
    keepOff(x, z) {
      const r = radiusOf(x, z);
      for (const [from, to] of STRIPS) if (r >= from && r <= to) return ROOM;
      return -1;
    },
  };
}
