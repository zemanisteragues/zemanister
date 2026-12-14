/** Mercury's words and its small picture. */
import type { WorldWords } from '../../contract/words';

export const WORDS: WorldWords = {
  short: 'Mercury',
  inSentence: 'Mercury',
  where: 'on Mercury',
  tagline: 'The fastest drive in the system, one step ahead of the sunrise.',
  accent: '#c9b8a0',
  glyph: {
    base: '#a59a8a',
    shade: '#48433d',
    patches: [
      { color: '#6b645c', points: [[-0.45, -0.3], [-0.2, -0.46], [0, -0.28], [-0.16, -0.08], [-0.42, -0.1]] },
      { color: '#6b645c', points: [[0.16, 0.2], [0.4, 0.12], [0.5, 0.34], [0.3, 0.5], [0.12, 0.4]] },
    ],
  },
};
