/**
 * The words of the black hole and its small picture. Its line in the picker is
 * the owner's own: the headline of `content.now`.
 */
import type { WorldWords } from '../../contract/words';
import type { PortfolioContent } from '../../content';

export const WORDS: WorldWords = {
  short: 'Black hole',
  inSentence: 'the black hole',
  where: 'at the black hole',
  tagline: (content: PortfolioContent) => content.now.headline,
  accent: '#ff9a3d',
  glyph: {
    base: '#000000',
    shade: '#000000',
    ring: { inner: 1.15, outer: 2.2, tilt: 14, color: '#ff9a3d' },
    hole: { glow: '#ffd9a8' },
  },
  badge: 'NOW',
};
