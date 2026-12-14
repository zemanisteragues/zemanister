/** Who lives on Mars and what grows there (decision 11; the words are the brief's). */
import type { WorldLifeDef } from '../../contract/life';
import { MARS_X } from './places';

export const LIFE: WorldLifeDef = {
  people: {
    name: 'Canal folk',
    about: "Tall thin cloaked beings who stack cairn towers and tend dry stone channels; a row of houses cut into the foot of a cliff away from the mesa's runway.",
  },
  plants: [
    { name: 'Bottle trees', about: 'Fat red-trunked trees with a tuft on top.' },
    { name: 'Rust thorns', about: 'Thorn bushes, and tumble-weeds that roll with the dust devils.' },
  ],
  // The plain east of High Table, under the rim: the one open ground clear of every place,
  // road and course, a hundred and seventy metres and more from the dust devils' patches. The
  // rim rises sheer four metres beyond the disc: the houses are cut into its foot.
  settlement: { center: [MARS_X + 172.3, 22], radius: 13 },
};
