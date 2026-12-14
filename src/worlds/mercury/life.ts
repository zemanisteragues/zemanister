/** Who lives on Mercury and what grows there (decision 11; the words are the brief's). */
import type { WorldLifeDef } from '../../contract/life';
import { CENTERS } from '../layout';

const [CX, CZ] = CENTERS.mercury;

export const LIFE: WorldLifeDef = {
  people: {
    name: 'Sunchasers',
    about: 'Small mirror-plated beings on stilts who keep ahead of the dawn; a caravan of parasol tents on sleds parked in the dark, mirrors folded.',
  },
  plants: [
    { name: 'Shutterblooms', about: 'Silver metal flowers that stand open in the dark and fold shut wherever the light reaches them.' },
    { name: 'Spike cacti', about: 'Tall spike cacti that fold shut in the light.' },
  ],
  // South-west of the massif, on the night side, inside the Rim Run just past the first scarp:
  // the one stretch of free ground there with no crater in it (the crater field follows from
  // the world's roads, places and bare strips: move any of those and look again).
  settlement: { center: [CX - 89, CZ + 56], radius: 16 },
};
