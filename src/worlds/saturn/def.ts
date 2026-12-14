/** Saturn: Ringside, on the rings. Three bands of ice to drive on round a real globe; the pack is ./pack.ts. */
import type { PlatformWorldDef } from '../../contract/world';
import { CENTERS } from '../layout';
import { FEEL } from './feel';
import { GLOBE_RADIUS, GROUND } from './ground';
import { LIFE } from './life';
import { ACTIVITIES, CLEAR, PAD, ROADS, ZONES } from './places';
import { SKY } from './sky';
import { SOUND } from './sound';
import { WORDS } from './words';

export const SATURN: PlatformWorldDef = {
  id: 'saturn',
  name: 'Saturn',
  center: CENTERS.saturn,
  radius: 232,
  recallRadius: 285, // beyond the outermost band: a fall off it at speed ends at fallY (back to where it last stood), not at the rim (back to the port)
  // The rings, not the planet: a light, floaty value reads better here than the giant's own.
  gravity: -6,
  seed: 85150,
  zones: ZONES,
  roads: ROADS,
  clear: CLEAR,
  pad: PAD,
  activities: ACTIVITIES,
  home: 'ringside',
  port: 'ringside',
  map: { body: { kind: 'planet', radius: GLOBE_RADIUS, color: '#d8c08a' } },
  // The planet stands in the middle, due north of the station. On a lap of a band it is abeam,
  // 53 degrees and more off the nose from the main band, and the chase view shows 34 either
  // side: leaning that far brings it into about a sixth of a 16:9 picture at speed there (a
  // quarter at rest; less from the outer band, more from the inner).
  view: { featureBearing: 0, lean: 34 },
  ...GROUND,
  sky: SKY,
  sound: SOUND,
  feel: FEEL,
  words: WORDS,
  life: LIFE,
};
