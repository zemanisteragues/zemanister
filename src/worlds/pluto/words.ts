/** The words of Pluto and its small picture: a brown globe with the pale heart on it. */
import type { WorldWords } from '../../contract/words';

export const WORDS: WorldWords = {
  short: 'Pluto',
  inSentence: 'Pluto',
  where: 'on Pluto',
  tagline: 'The furthest place from home, a heart of ice, and barely any gravity.',
  accent: '#d8c0a8',
  glyph: {
    base: '#b08672',
    shade: '#5e4238',
    patches: [
      // The heart.
      { color: '#ece6dc', points: [[0.1, 0.5], [-0.34, 0.08], [-0.34, -0.16], [-0.16, -0.26], [0.1, -0.08], [0.36, -0.26], [0.54, -0.16], [0.54, 0.08]] },
    ],
  },
};
