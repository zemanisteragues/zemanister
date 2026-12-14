/** The black hole: Last Stable Orbit, the owner's Now page. */
import type { PlatformWorldDef } from '../../contract/world';
import { CENTERS } from '../layout';
import { FEEL } from './feel';
import { GROUND, HOLE_RADIUS } from './ground';
import { LIFE } from './life';
import { ACTIVITIES, CLEAR, PAD, ROADS, ZONES } from './places';
import { SKY } from './sky';
import { SOUND } from './sound';
import { WORDS } from './words';

export const BLACKHOLE: PlatformWorldDef = {
  id: 'blackhole',
  name: 'The Black Hole',
  center: CENTERS.blackhole,
  radius: 255,
  recallRadius: 305, // beyond the ring: a fall at speed ends at fallY (back to where it last stood), not at the rim
  gravity: -10,
  seed: 120030,
  zones: ZONES,
  roads: ROADS,
  clear: CLEAR,
  pad: PAD,
  activities: ACTIVITIES,
  home: 'horizon',
  port: 'horizon',
  // On the map from the start, reachable without the rocket: it is the owner's Now page.
  open: true,
  map: { body: { kind: 'hole', radius: HOLE_RADIUS, color: '#000000' } },
  // The hole stands in the middle, due north of the station.
  view: { featureBearing: 0 },
  ...GROUND,
  sky: SKY,
  sound: SOUND,
  feel: FEEL,
  words: WORDS,
  life: LIFE,
};
