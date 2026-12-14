/** Who lives above Neptune and what grows there (decision 11; the words are the brief's). */
import type { WorldLifeDef } from '../../contract/life';
import { VILLAGE } from './course';

export const LIFE: WorldLifeDef = {
  people: {
    name: 'Kitefolk',
    about: 'Light beings with sail wings, tethered to the pier rails and leaning into the wind; windmill houses in the lee of the wall.',
  },
  plants: [
    { name: 'Streamer trees', about: 'Bare trunks in planters whose leaves are long ribbons that always stream downwind.' },
    { name: 'Wind grass', about: 'Wind grass along the rails.' },
  ],
  // The windmill houses: on the small deck joined to the Lee's east side, a little east of its
  // middle so that the way in from the yard stays open.
  settlement: { center: [VILLAGE.x + 3, VILLAGE.z], radius: 12 },
};
