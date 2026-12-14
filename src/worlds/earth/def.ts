/** Earth: Home Shore, an island in a sea. */
import type { FieldWorldDef } from '../../contract/world';
import { CENTERS } from '../layout';
import { FEEL } from './feel';
import { GROUND } from './ground';
import { LIFE } from './life';
import { ACTIVITIES, CLEAR, PAD, ROADS, ZONES } from './places';
import { SKY } from './sky';
import { SOUND } from './sound';
import { WORDS } from './words';

export const EARTH: FieldWorldDef = {
  id: 'earth',
  name: 'Earth',
  center: CENTERS.earth,
  // The sea is swimmable out to the ring of buoys, a little inside this (the coast is at about
  // 130 m); there a current takes the rover and carries it back to the beach (pack/shoreline.ts).
  radius: 205,
  recallRadius: 223,
  gravity: -15,
  seed: 63301,
  zones: ZONES,
  roads: ROADS,
  clear: CLEAR,
  pad: PAD,
  activities: ACTIVITIES,
  home: 'shore',
  port: 'shore',
  ...GROUND,
  sky: SKY,
  sound: SOUND,
  feel: FEEL,
  words: WORDS,
  life: LIFE,
};
