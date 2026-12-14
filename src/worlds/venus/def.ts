/** Venus: Cinder Rest, the lava lake and the volcano that feeds it. */
import type { FieldWorldDef } from '../../contract/world';
import { CENTERS } from '../layout';
import { FEEL } from './feel';
import { GROUND } from './ground';
import { LIFE } from './life';
import { ACTIVITIES, CLEAR, PAD, ROADS, ZONES } from './places';
import { SKY } from './sky';
import { SOUND } from './sound';
import { WORDS } from './words';

export const VENUS: FieldWorldDef = {
  id: 'venus',
  name: 'Venus',
  center: CENTERS.venus,
  radius: 165,
  recallRadius: 183,
  gravity: -12,
  seed: 52207,
  zones: ZONES,
  roads: ROADS,
  clear: CLEAR,
  pad: PAD,
  activities: ACTIVITIES,
  home: 'cinder',
  port: 'cinder',
  ...GROUND,
  sky: SKY,
  sound: SOUND,
  feel: FEEL,
  words: WORDS,
  life: LIFE,
};
