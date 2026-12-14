/** Who lives on Venus and what grows there (decision 11; the words are the brief's). */
import type { WorldLifeDef } from '../../contract/life';
import { CENTERS } from '../layout';

const [CX, CZ] = CENTERS.venus;

export const LIFE: WorldLifeDef = {
  people: {
    name: 'Drifters',
    about: 'Balloon-bodied beings floating on tethers above the basalt; round kiln houses with chimneys, lanterns strung between them.',
  },
  plants: [
    { name: 'Ember trees', about: 'Black glass trunks with glowing orange bulbs for fruit.' },
    { name: 'Chimney corals', about: 'Chimney corals in clumps near the lava.' },
  ],
  // South-west of the station, a row of lanterns away from its disc: clear of the lake, of both
  // lava channels and of the craters, on ground that rolls by a metre or two.
  settlement: { center: [CX - 70, CZ + 100], radius: 16 },
};
