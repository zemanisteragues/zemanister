/** The words of Mars and its small picture. */
import type { WorldWords } from '../../contract/words';
import { PALETTE } from '../palette';

export const WORDS: WorldWords = {
  short: 'Mars',
  inSentence: 'Mars',
  where: 'on Mars',
  tagline: 'Red ground, a canyon, a mesa and a sea of dunes.',
  // The colour of its chip in the travel lists until now (its ground's light tone).
  accent: '#d08a64',
  glyph: {
    base: '#b4674a',
    shade: '#6a3828',
    patches: [
      { color: '#f0e6e4', points: [[-0.3, -0.92], [0.3, -0.92], [0.18, -0.78], [-0.2, -0.78]] },
      { color: '#8a4a36', points: [[-0.6, 0.02], [-0.1, -0.1], [0.5, 0.04], [0.48, 0.14], [-0.12, 0.02], [-0.58, 0.12]] },
      { color: PALETTE.sand, points: [[0.1, 0.4], [0.5, 0.34], [0.44, 0.58], [0.14, 0.62]] },
    ],
  },
};
