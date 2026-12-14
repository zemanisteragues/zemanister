/**
 * Mars. Everything here was moved from config, the terrain, the sky, the audio, the rover and
 * the UI without changing a value.
 */
import type { FieldWorldDef } from '../../contract/world';
import { CENTERS } from '../layout';
import { FEEL } from './feel';
import { GROUND } from './ground';
import { LIFE } from './life';
import { MARS_ACTIVITIES, MARS_CLEAR, MARS_PAD, MARS_ROADS, MARS_ZONES } from './places';
import { SKY } from './sky';
import { SOUND } from './sound';
import { WORDS } from './words';

export const MARS: FieldWorldDef = {
  id: 'mars',
  name: 'Mars',
  center: CENTERS.mars,
  radius: 187,
  recallRadius: 205,
  // Half as heavy again as the moon: lower hops, more grip, a rover that feels its weight.
  gravity: -11.5,
  seed: 4172,
  zones: MARS_ZONES,
  roads: MARS_ROADS,
  clear: MARS_CLEAR,
  pad: MARS_PAD,
  activities: MARS_ACTIVITIES,
  home: 'base',
  port: 'base',
  ...GROUND,
  sky: SKY,
  sound: SOUND,
  feel: FEEL,
  words: WORDS,
  life: LIFE,
};
