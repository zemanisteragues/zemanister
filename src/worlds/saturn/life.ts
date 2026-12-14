/** Who lives on Saturn's rings and what grows there (decision 11; the words are the brief's). */
import type { WorldLifeDef } from '../../contract/life';
import { CAMP, polar } from './pack/layout';

export const LIFE: WorldLifeDef = {
  people: {
    name: 'Ringkeepers',
    about: 'Slender beings who skate the ice with long brooms, sweeping ring dust; fishing huts on the bands with lines down through holes in the ice.',
  },
  plants: [
    { name: 'Frost ferns', about: 'Curled ferns of frost growing on the ring.' },
    { name: 'Snowflake trees', about: 'Flat six-armed ice trees.' },
  ],
  // The fishing camp: on the outer band on the far side from the station, a little short of
  // due north, across the gap from where the groove of "Play the ring" ends. The band is 18 m
  // wide there; the disc keeps a metre and a half of it clear on either side. Its planet side
  // stays a bare lane (CAMP.lane in pack/layout.ts): the pack's fence keeps the camp off it.
  settlement: { center: polar(CAMP.bearing, CAMP.radius), radius: 8 },
};
