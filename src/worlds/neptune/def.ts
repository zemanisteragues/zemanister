/** Neptune: Gale Pier. One landing place behind a windbreak wall, and a pier that runs dead upwind to the Whistle. */
import type { PlatformWorldDef } from '../../contract/world';
import { CENTERS } from '../layout';
import { FEEL } from './feel';
import { GROUND } from './ground';
import { LIFE } from './life';
import { ACTIVITIES, CLEAR, PAD, ROADS, ZONES } from './places';
import { SKY } from './sky';
import { SOUND } from './sound';
import { WORDS } from './words';

export const NEPTUNE: PlatformWorldDef = {
  id: 'neptune',
  name: 'Neptune',
  center: CENTERS.neptune,
  radius: 185,
  recallRadius: 230, // beyond the decks: a fall at speed ends at fallY (back to where it last stood), not at the rim
  gravity: -10,
  seed: 105200,
  zones: ZONES,
  roads: ROADS,
  clear: CLEAR,
  pad: PAD,
  activities: ACTIVITIES,
  home: 'gale',
  port: 'gale',
  map: { backdrop: ['#12308a', '#2f5fd0', '#1f48b0', '#2f5fd0'] },
  // The pier and the Whistle lie due north of the Lee: opening views look that way.
  view: { featureBearing: 0 },
  ...GROUND,
  sky: SKY,
  sound: SOUND,
  feel: FEEL,
  words: WORDS,
  life: LIFE,
};
