/** Who keeps watch at the black hole and what grows there (decision 11; the words are the brief's). The ground was found by the world's builder. */
import type { WorldLifeDef } from '../../contract/life';
import { CENTERS } from '../layout';

const [CX, CZ] = CENTERS.blackhole;

export const LIFE: WorldLifeDef = {
  people: {
    name: 'Watchers',
    about: 'Tall still figures of light who sit along the Safe Line tending clocks, all facing the hole.',
  },
  plants: [
    { name: 'Glass reeds', about: 'Thin glowing reeds that all lean towards the centre, more steeply the nearer they stand.' },
    { name: 'Spiral vines', about: 'Spiral vines that lean towards the centre.' },
  ],
  // On the disc just outside the Safe Line, to the south-east (bearing 148, 122 m out): its
  // near edge is 9 m beyond the line, so that a dive never comes out among the houses; 57 m
  // off the pier, in sight of its head and of the station.
  settlement: { center: [CX + 64.6, CZ + 103.5], radius: 13 },
};
