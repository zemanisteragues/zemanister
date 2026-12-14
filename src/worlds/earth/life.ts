/** Who lives on Earth and what grows there (decision 11; the words are the brief's). */
import type { WorldLifeDef } from '../../contract/life';
import { CENTERS } from '../layout';

const [CX, CZ] = CENTERS.earth;

export const LIFE: WorldLifeDef = {
  people: {
    name: 'Holiday-makers',
    about: "One or two of each of the other worlds' beings on the beach in deck chairs and under parasols (Earth is where everyone comes on holiday), and a small fishing village.",
  },
  plants: [
    { name: 'Palms', about: 'Palms along the beach.' },
    { name: 'Oaks and pines', about: 'Round oaks and pines on the meadow and the hill.' },
    { name: 'Flowers', about: 'Patches of flowers.' },
    { name: 'Bushes and grass', about: "Bushes at the wood's edge, tufts of grass on the meadow, marram on the upper beach." },
  ],
  // The fishing village: at the top of the west beach, where the lane from the port ends. The
  // sand begins 17 m further out and the waterline lies about 30 m from its middle.
  settlement: { center: [CX - 106, CZ - 4], radius: 15 },
};
