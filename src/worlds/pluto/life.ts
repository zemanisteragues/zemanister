/** Who lives on Pluto and what grows there (decision 11; the words are the brief's). */
import type { WorldLifeDef } from '../../contract/life';
import { CENTERS } from '../layout';

const [CX, CZ] = CENTERS.pluto;

export const LIFE: WorldLifeDef = {
  people: {
    name: 'Lanternkeepers',
    about: 'Small round beings carrying lanterns who hop in slow motion; a village of lantern-lit ice huts at the edge of the heart.',
  },
  plants: [
    { name: 'Frost puffs', about: 'Puffball trees whose heads drift slowly upward when touched and settle again.' },
    { name: 'Heart moss', about: "Pale heart moss on the plain's edge." },
  ],
  // On the highland at the edge of the heart's west lobe, where the track from the station
  // ends: near enough to be seen from the pad, and off every line between two vents. (The
  // first draft stood it 155 m from the station, across the ice, where nothing led to it.)
  settlement: { center: [CX - 113, CZ + 60], radius: 14 },
};
