/** Who lives on the moon and what grows there (decision 11; the words are the brief's). */
import type { WorldLifeDef } from '../../contract/life';

export const LIFE: WorldLifeDef = {
  people: {
    name: 'Burrowers',
    about: 'Shy round dust-coloured beings that pop out of small domed burrows in the craters at the edge of the map and duck when the rover passes close.',
  },
  plants: [
    { name: 'Moonshrooms', about: 'Pale glowing mushrooms in crater shade.' },
    { name: 'Glass lilies', about: 'Thin glass-leaved shrubs in the empty stretches between places.' },
  ],
  // The burrows: free regolith by the western rim, 36 m off the ring road between the gym and
  // the lake (the periscope shows from it), clear of every place, road and crater lip.
  settlement: { center: [-202, -98], radius: 14 },
};
