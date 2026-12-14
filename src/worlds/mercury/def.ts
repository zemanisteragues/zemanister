/** Mercury: Dawnline Station, the Rim Run and the dawn that is outrun on it. */
import type { FieldWorldDef } from '../../contract/world';
import { CENTERS } from '../layout';
import { FEEL } from './feel';
import { GROUND } from './ground';
import { LIFE } from './life';
import { ACTIVITIES, CLEAR, PAD, ROADS, ZONES } from './places';
import { SKY } from './sky';
import { SOUND } from './sound';
import { WORDS } from './words';

export const MERCURY: FieldWorldDef = {
  id: 'mercury',
  name: 'Mercury',
  center: CENTERS.mercury,
  radius: 160,
  recallRadius: 178,
  gravity: -9,
  seed: 31088,
  zones: ZONES,
  roads: ROADS,
  clear: CLEAR,
  pad: PAD,
  activities: ACTIVITIES,
  home: 'dawnline',
  port: 'dawnline',
  ...GROUND,
  sky: SKY,
  sound: SOUND,
  feel: FEEL,
  words: WORDS,
  life: LIFE,
};
