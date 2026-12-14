/**
 * Uranus: a world of ice lying on its side. The Tiltyard (the port, on its grip mat), the
 * Rink with its curling sheet, three dishes of blue ice, and the Sidlers' settlement.
 */
import type { FieldWorldDef } from '../../contract/world';
import { CENTERS } from '../layout';
import { FEEL } from './feel';
import { GROUND } from './ground';
import { LIFE } from './life';
import { ACTIVITIES, CLEAR, PAD, ROADS, ZONES } from './places';
import { SKY } from './sky';
import { SOUND } from './sound';
import { WORDS } from './words';

export const URANUS: FieldWorldDef = {
  id: 'uranus',
  name: 'Uranus',
  center: CENTERS.uranus,
  radius: 155,
  recallRadius: 173,
  gravity: -9,
  seed: 94415,
  zones: ZONES,
  roads: ROADS,
  clear: CLEAR,
  pad: PAD,
  activities: ACTIVITIES,
  home: 'tiltyard',
  port: 'tiltyard',
  // The near leg of the rings stands in the north, a little east of the walkway.
  view: { featureBearing: 10 },
  ...GROUND,
  sky: SKY,
  sound: SOUND,
  feel: FEEL,
  words: WORDS,
  life: LIFE,
};
