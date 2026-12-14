/** The words of Saturn and its small picture. */
import type { WorldWords } from '../../contract/words';

export const WORDS: WorldWords = {
  short: 'Saturn',
  inSentence: 'Saturn',
  where: "on Saturn's rings",
  tagline: 'Three bands of ice round a giant, and a tune to play by driving them.',
  accent: '#e6d3a0',
  glyph: {
    base: '#e8d6a2',
    shade: '#8a6e3e',
    bands: ['#c8ac70', '#f6ecc8', '#c8ac70', '#e8d6a2', '#b89858'],
    ring: { inner: 1.36, outer: 2.05, tilt: 18, color: '#d8c8a0' },
  },
};
