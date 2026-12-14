/** Who lives on Uranus and what grows there (decision 11; the people and the pines are the brief's, the frost is the builder's). */
import type { WorldLifeDef } from '../../contract/life';
import { CENTERS } from '../layout';

const [CX, CZ] = CENTERS.uranus;

export const LIFE: WorldLifeDef = {
  people: {
    name: 'Sidlers',
    about: 'Crab-like beings who only walk sideways; domed ice houses built on their sides, doors facing up.',
  },
  plants: [
    { name: 'Flat pines', about: 'Cyan ice pines that grow sideways along the ground instead of up, all pointing the same way.' },
    { name: 'Combed frost', about: 'Tufts of frost grass laid flat along the ice, the way the pines point.' },
  ],
  // West-south-west of the Rink, clear of the dishes, the sheet and the station: 114 m from the
  // mat's middle, at the end of the lane of leaning lamps.
  settlement: { center: [CX - 100, CZ + 50], radius: 16 },
};
