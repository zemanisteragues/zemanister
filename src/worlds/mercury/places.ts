/**
 * Mercury's places: Dawnline Station, the Rim Run, and the ground the dawn run is driven on.
 *
 * The world is laid out on one line: the dawn line, which runs due south from the Gnomon on
 * the central massif, through the pad and down the station's lane to the Rim Run. West of it
 * is the night side (see 'night-side' in ground.ts), east of it the day. The run starts where
 * the line meets the Rim Run and goes west, clockwise seen from above, into the dark.
 */
import type { ActivityDef } from '../../types';
import type { ClearStrip, RoadDef } from '../../contract/ground';
import type { PadDef, ZoneDef } from '../../contract/world';
import { CENTERS } from '../layout';
import { trailStrips } from './pack/trail-course';

const [CX, CZ] = CENTERS.mercury;

/** Radius of the Rim Run, the closed ring road round the world (about 880 m round). */
export const RIM_RUN_RADIUS = 140;
/** Width of the Rim Run: wide enough to hold a line at 29 m/s. */
export const RIM_RUN_WIDTH = 9;

/**
 * The dial: the bare apron round the central massif, out to this radius. No crater, rock or
 * plant stands on it; it is the tightest circle the dawn run can be driven on.
 */
export const DIAL_RADIUS = 58;

/**
 * The rays: bare lanes that leave the Rim Run and curl in to the dial. They are the ways to
 * cut inward during the dawn run. Each leans forward, the way the Rim Run is lapped, at half a
 * right angle to it all the way in: a rover that takes one keeps most of its speed round the
 * Gnomon while it closes on it, where a straight line in would stand still against the
 * turning dawn. They leave the Rim Run at these angles (degrees clockwise from due south, seen
 * from above), between the station, the scarps, the caravan, the cold trap and the mirrors.
 */
export const RAY_STARTS: readonly number[] = [12, 95, 148, 205, 245, 285];
/** Each runs between these distances from the centre, and is kept bare this far either side. */
export const RAY = { from: DIAL_RADIUS + 4, to: RIM_RUN_RADIUS - RIM_RUN_WIDTH / 2, halfWidth: 4.5 } as const;
/** Metres along a ray from the Rim Run to the dial. */
export const RAY_LENGTH = (RAY.to - RAY.from) * Math.SQRT2;

/** The point of the ray that leaves the Rim Run `start` degrees round from due south, `along` metres down it. */
export function rayAt(start: number, along: number): [number, number] {
  // At half a right angle to the circle the distance from the centre falls evenly with the
  // way gone, and the angle turned is the logarithm of how far it has fallen.
  const radius = RAY.to - along * Math.SQRT1_2;
  const angle = (start * Math.PI) / 180 + Math.log(RAY.to / radius);
  return [CX - Math.sin(angle) * radius, CZ + Math.cos(angle) * radius];
}

/** Metres from (x, z) to the stud line of the nearest ray; Infinity where no ray is near. */
export function rayGap(x: number, z: number): number {
  const dx = x - CX;
  const dz = z - CZ;
  const radius = Math.hypot(dx, dz);
  if (radius < RAY.from - 24 || radius > RAY.to + 24) return Infinity;
  const angle = Math.atan2(-dx, dz);
  // The ray's own point at this distance from the centre (or its end, beyond either end).
  const on = Math.min(RAY.to, Math.max(RAY.from, radius));
  const turned = Math.log(RAY.to / on);
  let gap = Infinity;
  for (const start of RAY_STARTS) {
    const at = (start * Math.PI) / 180 + turned;
    let across: number;
    if (on === radius) {
      // A ray crosses every circle at half a right angle: a metre round the circle is 0.71 m across it.
      const off = Math.atan2(Math.sin(angle - at), Math.cos(angle - at));
      across = Math.abs(off) * radius * Math.SQRT1_2;
    } else {
      across = Math.hypot(x - (CX - Math.sin(at) * on), z - (CZ + Math.cos(at) * on));
    }
    if (across < gap) gap = across;
  }
  return gap;
}

/**
 * The berth of a ray: nothing SOLID (a cactus, a boulder) stands this near its stud line. The
 * bare lane itself is only `RAY.halfWidth` wide, and a rover at 19 to 29 m/s does not hold a
 * line that well: one driven 7 m wide of the studs met a cactus and stopped dead. With this
 * berth a rover driven 9 m wide of them, either side, all the way down, meets nothing. It is
 * widest at the mouth, where a rover turning in off the Rim Run runs widest.
 */
export const RAY_BERTH = { lane: 13, mouth: 19, mouthOver: 28 } as const;

/** Is (x, z) on the berth of a ray, widened by `more` metres? Pure: the plants and the rocks ask it for every spot. */
export function onRayBerth(x: number, z: number, more = 0): boolean {
  const gap = rayGap(x, z);
  if (gap === Infinity) return false;
  const radius = Math.hypot(x - CX, z - CZ);
  const mouth = Math.min(1, Math.max(0, (radius - (RAY.to - RAY_BERTH.mouthOver)) / RAY_BERTH.mouthOver));
  return gap < RAY_BERTH.lane + (RAY_BERTH.mouth - RAY_BERTH.lane) * mouth + more;
}

/**
 * Solid things keep to this ring: clear of the dial's stones by a rover's width and more, and
 * off the inner verge of the Rim Run, where a rover that runs wide at boost needs room.
 */
export const SOLID_RING = [DIAL_RADIUS + 10, RIM_RUN_RADIUS - RIM_RUN_WIDTH / 2 - 9.5] as const;

/** A ray is a curve: kept bare as a chain of this many short straight strips. */
const RAY_PIECES = 9;

function rayStrips(): ClearStrip[] {
  const strips: ClearStrip[] = [];
  for (const start of RAY_STARTS) {
    for (let i = 0; i < RAY_PIECES; i++) {
      strips.push({
        id: `ray-${start}-${i}`,
        from: rayAt(start, (i / RAY_PIECES) * RAY_LENGTH),
        to: rayAt(start, ((i + 1) / RAY_PIECES) * RAY_LENGTH),
        halfWidth: RAY.halfWidth,
      });
    }
  }
  return strips;
}

/** Where the sun-tracking mirrors stand: east of the station, on the day side. */
export const MIRROR_FIELD = { center: [CX + 54, CZ + 92] as const, radius: 13 };

export const ZONES: readonly ZoneDef[] = [
  {
    id: 'dawnline',
    world: 'mercury',
    kind: 'port',
    name: 'Dawnline Station',
    subtitle: 'Outrun the dawn',
    // South of the central massif, inside the Rim Run, astride the dawn line.
    center: [CX, CZ + 96],
    radius: 33,
    // South of the pad, facing the rocket and, beyond it, the Gnomon; far enough short of the
    // station's gate that the camera, which follows the rover, does not stand under it.
    spawn: { x: CX, z: CZ + 112, heading: 0 },
    color: '#ffb057',
    blurb: 'A station on the line between night and day, on the fastest world there is. Wake the dawn, then stay ahead of its light for as long as you can.',
    short: 'Dawn',
  },
];

/** `count` points on a circle round the centre, starting due south and running clockwise seen from above. */
function ring(radius: number, count: number): [number, number][] {
  const points: [number, number][] = [];
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    points.push([CX - Math.sin(angle) * radius, CZ + Math.cos(angle) * radius]);
  }
  return points;
}

export const ROADS: readonly RoadDef[] = [
  // The Rim Run: a smooth closed loop.
  { id: 'rim-run', points: ring(RIM_RUN_RADIUS, 16), width: RIM_RUN_WIDTH, closed: true },
  // From the station's south edge out to the Rim Run, along the dawn line.
  { id: 'dawnline-spur', points: [[CX, CZ + 123], [CX, CZ + 131], [CX, CZ + 139]], width: 7 },
];

export const CLEAR: readonly ClearStrip[] = [
  // The dial round the Gnomon: the last and tightest lap of the dawn run.
  { id: 'gnomon-dial', from: [CX, CZ], to: [CX, CZ], halfWidth: DIAL_RADIUS },
  { id: 'mirror-field', from: MIRROR_FIELD.center, to: MIRROR_FIELD.center, halfWidth: MIRROR_FIELD.radius },
  // No crater, rock or cactus on a ray: a lane that is marked must be drivable at speed.
  ...rayStrips(),
  // The memory trail, round the east side of the station (pack/trail-course.ts, pure numbers):
  // its line, its sign and its closing cairn. It touches no bowl of the crater field as built.
  ...trailStrips(),
];

/** Inside the station's disc, north of its centre: the ramp comes down towards the spawn. */
export const PAD: PadDef = { x: CX, z: CZ + 90 };

export const ACTIVITIES: readonly ActivityDef[] = [
  // Score is seconds survived on the night side. The marks are measured: see pack/dawn.ts.
  { id: 'mercury.dawn', zone: 'dawnline', title: 'Outrun the dawn', kind: 'score', unit: 's', decimals: 1, medals: [82, 60, 30], roaming: true, ghost: { course: 1 } },
];
