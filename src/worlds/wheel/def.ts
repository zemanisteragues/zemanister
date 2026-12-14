/**
 * The Wheel: a ring station that is driven on from inside. As it stands it is a strip of
 * meadow 756.25 m long from north to south and 82.5 m wide; the picture rolls it into a ring
 * of radius 120 m (contract/ring.ts, core/ring.ts) that turns once in 31 s, and its weight is
 * that turning (pack/spin.ts). The pack is ./pack.ts.
 */
import type { CustomGround, GroundCommon } from '../../contract/ground';
import type { WorldCore } from '../../contract/world';
import { CENTERS } from '../layout';
import { FEEL } from './feel';
import { GROUND } from './ground';
import { LIFE } from './life';
import { ACTIVITIES, CLEAR, PAD, ROADS, ZONES } from './places';
import { SKY } from './sky';
import { SOUND } from './sound';
import { WORDS } from './words';

export const WHEEL: WorldCore & GroundCommon & CustomGround = {
  id: 'wheel',
  name: 'The Wheel',
  center: CENTERS.wheel,
  // The strip's far corners, with the 11 m a rover is carried within, lie 391 m from the centre; with its margins, 421 m.
  radius: 400,
  recallRadius: 430,
  // The spin's own at the floor: RING.spin squared times RING.radius (worlds/check.ts holds the two together).
  gravity: -4.81,
  seed: 314159,
  zones: ZONES,
  roads: ROADS,
  clear: CLEAR,
  pad: PAD,
  activities: ACTIVITIES,
  home: 'roundhouse',
  port: 'roundhouse',
  map: { extent: 420 },
  // The land ahead climbs into the upper picture: the view rests lower than elsewhere, and may be
  // pulled down past its floor to look up at the land overhead.
  view: { featureBearing: 0, pitch: 9, up: 80 },
  ...GROUND,
  sky: SKY,
  sound: SOUND,
  feel: FEEL,
  words: WORDS,
  life: LIFE,
};
