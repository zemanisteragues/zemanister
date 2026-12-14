/** The words of Neptune and its small picture. */
import type { WorldWords } from '../../contract/words';

export const WORDS: WorldWords = {
  short: 'Neptune',
  inSentence: 'Neptune',
  where: 'above Neptune',
  tagline: 'One long pier, the deepest blue, and a gale that never drops.',
  accent: '#5f8cff',
  glyph: {
    base: '#2f5fd0',
    shade: '#12308a',
    bands: ['#2f5fd0', '#6f98f0', '#2f5fd0', '#1f48b0'],
    patches: [{ color: '#0c1f5c', points: [[-0.3, 0.2], [-0.08, 0.14], [0.02, 0.24], [-0.1, 0.34], [-0.28, 0.3]] }],
  },
};
