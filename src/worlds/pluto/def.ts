/** Pluto: Far Post, at the edge of the heart. */
import type { FieldWorldDef } from '../../contract/world';
import { CENTERS } from '../layout';
import { FEEL } from './feel';
import { GROUND } from './ground';
import { LIFE } from './life';
import { ACTIVITIES, CLEAR, PAD, ROADS, ZONES } from './places';
import { SKY } from './sky';
import { SOUND } from './sound';
import { WORDS } from './words';

export const PLUTO: FieldWorldDef = {
  id: 'pluto',
  name: 'Pluto',
  center: CENTERS.pluto,
  radius: 145,
  recallRadius: 163,
  gravity: -3.5,
  seed: 119340,
  zones: ZONES,
  roads: ROADS,
  clear: CLEAR,
  pad: PAD,
  activities: ACTIVITIES,
  home: 'farpost',
  port: 'farpost',
  // The big moon over the ice mountains, a little west of north (see CHARON in sky.ts).
  view: { featureBearing: -20 },
  ...GROUND,
  sky: SKY,
  sound: SOUND,
  feel: FEEL,
  words: WORDS,
  life: LIFE,
};
