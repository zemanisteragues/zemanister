/** Jupiter: Stormwatch Deck, slate decks in the cloud tops of a giant. Its code is ./pack.ts. */
import type { PlatformWorldDef } from '../../contract/world';
import { CENTERS } from '../layout';
import { FEEL } from './feel';
import { GROUND } from './ground';
import { LIFE } from './life';
import { ACTIVITIES, CLEAR, PAD, ROADS, ZONES } from './places';
import { SKY } from './sky';
import { SOUND } from './sound';
import { WORDS } from './words';

export const JUPITER: PlatformWorldDef = {
  id: 'jupiter',
  name: 'Jupiter',
  center: CENTERS.jupiter,
  radius: 150,
  recallRadius: 168,
  gravity: -22,
  seed: 74410,
  zones: ZONES,
  roads: ROADS,
  clear: CLEAR,
  pad: PAD,
  activities: ACTIVITIES,
  home: 'stormwatch',
  port: 'stormwatch',
  map: { backdrop: ['#e8cfa0', '#c08a54', '#f6ead0', '#a8683a', '#e8cfa0', '#c08a54'] },
  ...GROUND,
  sky: SKY,
  sound: SOUND,
  feel: FEEL,
  words: WORDS,
  life: LIFE,
};
