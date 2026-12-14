/** The words of Earth and its small picture. */
import type { WorldWords } from '../../contract/words';

export const WORDS: WorldWords = {
  short: 'Earth',
  inSentence: 'Earth',
  where: 'on Earth',
  tagline: 'A green island in a blue sea, and a flock of sheep with ideas of its own.',
  accent: '#5fb0ff',
  glyph: {
    base: '#2f7fc0',
    shade: '#123a7a',
    patches: [
      { color: '#4f8a48', points: [[-0.55, -0.3], [-0.2, -0.5], [0.05, -0.3], [-0.1, 0.05], [-0.4, 0.1]] },
      { color: '#4f8a48', points: [[0.2, 0.05], [0.55, 0], [0.5, 0.4], [0.25, 0.5]] },
      { color: '#e0e4e8', points: [[-0.3, -0.92], [0.3, -0.92], [0.2, -0.8], [-0.2, -0.8]] },
    ],
  },
};
