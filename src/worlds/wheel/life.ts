/** Who lives on the Wheel and what grows there. (Claude's designs: the owner has not commented on them.) */
import type { WorldLifeDef } from '../../contract/life';

export const LIFE: WorldLifeDef = {
  people: {
    name: 'Turners',
    about: 'Round amber beings with a fin either side, who roll wherever they go and stop to watch the stars go by.',
  },
  plants: [
    { name: 'Wheel grass', about: 'A soft meadow grass, in tufts all round the ring.' },
    { name: 'Wheel bloom', about: 'Low shrubs in pale flower, in drifts between the road and the walls.' },
  ],
  // No settlement: the Turners roam the meadow of the middle of the strip (pack/layout.ts), and
  // none has its patch within RING.herd of the Meridian.
};
