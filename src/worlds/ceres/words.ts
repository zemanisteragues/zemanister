/** The words of Ceres and its small picture: a grey globe with its bright salt spots. */
import type { WorldWords } from '../../contract/words';

export const WORDS: WorldWords = {
  short: 'Ceres',
  inSentence: 'Ceres',
  where: 'on Ceres',
  tagline: 'The application in one small world: projects to switch on, achievements, reasons and teams.',
  accent: '#bfe6ff',
  glyph: {
    base: '#9a9da8',
    shade: '#4e505a',
    patches: [
      { color: '#f2f8ff', points: [[-0.1, -0.2], [0.06, -0.3], [0.2, -0.18], [0.12, -0.02], [-0.06, -0.04]] },
      { color: '#f2f8ff', points: [[0.34, 0.2], [0.46, 0.16], [0.5, 0.28], [0.38, 0.32]] },
      { color: '#6e717c', points: [[-0.5, 0.3], [-0.34, 0.22], [-0.24, 0.36], [-0.36, 0.5], [-0.52, 0.44]] },
    ],
  },
  badge: 'APPLY',
};
