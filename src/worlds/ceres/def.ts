/** Ceres: the Commons, the small world kept for the admissions reader. */
import type { FieldWorldDef } from '../../contract/world';
import { CENTERS } from '../layout';
import { FEEL } from './feel';
import { GROUND } from './ground';
import { LIFE } from './life';
import { ACTIVITIES, CLEAR, PAD, ROADS, ZONES } from './places';
import { SKY } from './sky';
import { SOUND } from './sound';
import { WORDS } from './words';

export const CERES: FieldWorldDef = {
  id: 'ceres',
  name: 'Ceres',
  center: CENTERS.ceres,
  radius: 110,
  recallRadius: 128,
  gravity: -4.5,
  seed: 271828,
  zones: ZONES,
  roads: ROADS,
  clear: CLEAR,
  pad: PAD,
  activities: ACTIVITIES,
  home: 'commons',
  port: 'commons',
  // Reachable from the first visit: a reader who came by the college link starts here.
  open: true,
  view: { featureBearing: 0 },
  ...GROUND,
  sky: SKY,
  sound: SOUND,
  feel: FEEL,
  words: WORDS,
  life: LIFE,
};
