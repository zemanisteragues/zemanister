/**
 * The moon: the home world. Everything here was moved from config, the terrain, the sky, the
 * audio, the rover and the UI without changing a value.
 */
import type { FieldWorldDef } from '../../contract/world';
import { CENTERS } from '../layout';
import { FEEL } from './feel';
import { GROUND, MOON_GRAVITY, MOON_RADIUS, MOON_RECALL_RADIUS } from './ground';
import { LIFE } from './life';
import { ACTIVITIES, PAD, ROADS, ZONES } from './places';
import { SKY } from './sky';
import { SOUND } from './sound';
import { WORDS } from './words';

export const MOON: FieldWorldDef = {
  id: 'moon',
  name: 'The Moon',
  center: CENTERS.moon,
  radius: MOON_RADIUS,
  recallRadius: MOON_RECALL_RADIUS,
  gravity: MOON_GRAVITY,
  seed: 20417,
  zones: ZONES,
  roads: ROADS,
  clear: [],
  pad: PAD,
  activities: ACTIVITIES,
  home: 'landing',
  port: 'launch',
  // Leave room for the Projects label below the launch marker at the landing pad.
  map: { viewRadius: 182 },
  ...GROUND,
  sky: SKY,
  sound: SOUND,
  feel: FEEL,
  words: WORDS,
  life: LIFE,
};
