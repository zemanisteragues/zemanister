/** The moon's words and its small picture. The names are what the UI derived from 'The Moon' until now. */
import type { WorldWords } from '../../contract/words';
import { PALETTE } from '../palette';

export const WORDS: WorldWords = {
  short: 'Moon',
  inSentence: 'the Moon',
  where: 'on the Moon',
  tagline: 'Where the outpost stands, and where every visit starts.',
  // The colour of its chip in the travel lists until now (its ground's light tone).
  accent: PALETTE.groundLight,
  glyph: {
    base: PALETTE.groundLight,
    shade: PALETTE.groundDark,
    patches: [
      { color: PALETTE.crater, points: [[-0.5, -0.35], [-0.28, -0.5], [-0.1, -0.32], [-0.22, -0.12], [-0.46, -0.14]] },
      { color: PALETTE.crater, points: [[0.2, 0.1], [0.42, 0.04], [0.52, 0.24], [0.36, 0.4], [0.18, 0.3]] },
      { color: PALETTE.crater, points: [[-0.3, 0.42], [-0.14, 0.36], [-0.08, 0.52], [-0.24, 0.6]] },
    ],
  },
};
