/** Who lives above Jupiter and what grows there (decision 11; the words are the brief's). */
import type { WorldLifeDef } from '../../contract/life';
import { CENTERS } from '../layout';

const [CX, CZ] = CENTERS.jupiter;

export const LIFE: WorldLifeDef = {
  people: {
    name: 'Gasfarers',
    about: 'Squat, wide beings in round diving suits who waddle (everything is heavy), with small airships moored to the decks.',
  },
  plants: [
    { name: 'Sky kelp', about: 'Tall stalks with gas bladders rising from the clouds past the deck edges and swaying.' },
    { name: 'Anvil moss', about: 'Planters of anvil moss on the decks.' },
  ],
  // On the east deck, away from the main deck where the stomp is played: the diving bells stand
  // round its far rim, and the way in from the bridge is kept open (pack.ts).
  settlement: { center: [CX + 107, CZ - 20], radius: 12 },
};
