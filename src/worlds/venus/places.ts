/**
 * The places of Venus: Cinder Rest, its one zone and landing place, the short road from it to
 * the west shore of the lava lake, and the crossing that starts where the road ends.
 */
import type { ActivityDef } from '../../types';
import type { ClearStrip, RoadDef } from '../../contract/ground';
import type { PadDef, ZoneDef } from '../../contract/world';
import { CENTERS } from '../layout';

const [CX, CZ] = CENTERS.venus;

export const ZONES: readonly ZoneDef[] = [
  {
    id: 'cinder',
    world: 'venus',
    kind: 'port',
    name: 'Cinder Rest',
    subtitle: 'Hop the lava',
    // South of the centre, beside the lava lake (see LAVA_LAKE in ground.ts).
    center: [CX - 10, CZ + 70],
    radius: 30,
    // South of the pad, facing the rocket and, through the haze, the volcano.
    spawn: { x: CX - 10, z: CZ + 94, heading: 0 },
    color: '#ff7a2e',
    blurb: 'A rest stop on dark basalt under a thick amber sky, beside a lake of lava. Cross the lake on slabs of crust that sink under the wheels.',
    short: 'Lava',
  },
];

export const ROADS: readonly RoadDef[] = [
  // From the station's east edge to the shore of the lava lake.
  { id: 'cinder-shore', points: [[CX + 22, CZ + 68], [CX + 30, CZ + 64], [CX + 38, CZ + 61]], width: 6 },
];

export const CLEAR: readonly ClearStrip[] = [];

export const PAD: PadDef = { x: CX - 10, z: CZ + 66 };

export const ACTIVITIES: readonly ActivityDef[] = [
  /**
   * The clock runs shore to shore across the lake (pack/crossing.ts). The marks, from scripted
   * runs on the course as built (eighteen hops of about 2.1 s each, three hairpins on islets):
   *   52.2 to 53.2 s    hopping 0.12 to 0.15 s after every landing, the nose turned for the
   *                     next leg while still in the air over each islet
   *   54.1 to 54.8 s    hopping 0.15 to 0.25 s after landing, no turn in the air
   *   55.4 to 56.3 s    hopping 0.3 s after landing
   *   56.9 to 60.1 s    hopping 0.5 to 0.7 s after landing
   *   84.2 to 95.2 s    stopping on every slab, or wobbly, with one to four dips into the lava
   *                     (4 s and the way back from the islet each time)
   * Gold is a clean run with no time lost on a slab or an islet; silver a clean run at ease,
   * or a brisk one with a dip. Bronze is for a first crossing: drivers that held the throttle
   * 0.6 to 1.1 s on every slab and aimed a metre or more wide took 90 s with three dips, 123 s
   * with seven and 146 s with eight (and did not finish at all with sixteen), so it allows eight.
   */
  { id: 'venus.crust', zone: 'cinder', title: 'Crust crossing', kind: 'time', medals: [55, 70, 150], roaming: true, ghost: { course: 1 } },
];
