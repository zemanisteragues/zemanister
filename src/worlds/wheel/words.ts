/** The words of the Wheel and its small picture: a tilted ring, hull outside and meadow inside, with nothing in the middle. */
import type { WorldWords } from '../../contract/words';

export const WORDS: WorldWords = {
  short: 'Wheel',
  inSentence: 'the Wheel',
  where: 'on the Wheel',
  tagline: 'A ring of land that turns to make its own weight: drive up the wall and over your own head.',
  accent: '#ffd27a',
  glyph: {
    base: '#e9ecef',
    shade: '#7d8794',
    wheel: { rim: '#e9ecef', land: '#5f8a4c', tilt: 58 },
  },
};
