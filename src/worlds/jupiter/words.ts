/** The words of Jupiter and its small picture. */
import type { WorldWords } from '../../contract/words';

export const WORDS: WorldWords = {
  short: 'Jupiter',
  inSentence: 'Jupiter',
  where: 'above Jupiter',
  tagline: 'Decks in the cloud tops, a storm the size of a world, and a rover that weighs a ton.',
  accent: '#e0b070',
  glyph: {
    base: '#e8cfa0',
    shade: '#7a4a2a',
    bands: ['#c08a54', '#f6ead0', '#c08a54', '#e8cfa0', '#a8683a', '#e8cfa0', '#c08a54'],
    patches: [{ color: '#c2452a', points: [[0.12, 0.26], [0.34, 0.2], [0.46, 0.3], [0.34, 0.4], [0.14, 0.36]] }],
  },
};
