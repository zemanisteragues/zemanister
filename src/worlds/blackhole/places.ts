/**
 * The places of the black hole, from the world brief, as its builder left them (the dive's
 * medals are measured; the dock's are reasoned, not driven; the orbit's are from minutes driven
 * in the game).
 *
 * This world is the owner's "Now" page, read by driving: every word on its gate sign, its
 * panels and its clocks comes from `ctx.content.now`. Nothing about their work is written here.
 */
import type { ActivityDef } from '../../types';
import type { ClearStrip, RoadDef } from '../../contract/ground';
import type { PadDef, ZoneDef } from '../../contract/world';
import type { PortfolioContent } from '../../content';
import { CENTERS } from '../layout';
import { SAFE_LINE } from './ground';

const [CX, CZ] = CENTERS.blackhole;

/** Distance of the station's centre south of the hole. (The Safe Line is part of the ground: see ground.ts.) */
export const STATION_DISTANCE = 215;
export { SAFE_LINE };

export const ZONES: readonly ZoneDef[] = [
  {
    id: 'horizon',
    world: 'blackhole',
    kind: 'port',
    name: 'Last Stable Orbit',
    subtitle: 'What has all my time',
    // A platform 215 m south of the hole. Its disc overlaps the rim of the accretion disc, and
    // the pier (the road 'now-pier') runs on from it towards the Safe Line.
    center: [CX, CZ + STATION_DISTANCE],
    radius: 34,
    // 24 m south of the pad, facing the rocket and, straight ahead, the gate and the hole. Not
    // further: the deck ends 16 m behind it, and the board that stands there to turn a rover
    // coming down the ramp must stay behind the view from here.
    spawn: { x: CX, z: CZ + STATION_DISTANCE + 18, heading: 0 },
    color: '#ff9a3d',
    blurb: (content: PortfolioContent) =>
      `What has all my time right now: ${content.now.headline}. Read it on the way down the pier, then cross the Safe Line as far as you dare and come back out. Or take a minute in orbit round it.`,
    short: 'Now',
  },
];

export const ROADS: readonly RoadDef[] = [
  // The pier: from the station's north edge onto the disc, towards the Safe Line. The gate sign
  // and the three panels of the Now page stand along it.
  { id: 'now-pier', points: [[CX, CZ + 186], [CX, CZ + 150], [CX, CZ + 112]], width: 14 },
];

/**
 * The dive's course is everything inside the Safe Line: a rover may come out over the line
 * anywhere round it, at speed. So the whole of it stays bare, and four metres beyond.
 */
export const CLEAR: readonly ClearStrip[] = [{ id: 'dive-course', from: [CX, CZ], to: [CX, CZ], halfWidth: SAFE_LINE + 4 }];

/** 6 m north of the platform's centre: the deck is solid for 28 m round it. */
export const PAD: PadDef = { x: CX, z: CZ + STATION_DISTANCE - 6 };

export const ACTIVITIES: readonly ActivityDef[] = [
  // Score is metres past the Safe Line at the deepest point of a dive that came back out. The
  // disc ends 66 m past the line. Measured with scripted runs (see pack/dive.ts):
  //   bronze 25   in over the line and round again: a turn begun 8 m past it comes out at 26 m
  //   silver 45   a turn begun 24 to 30 m past the line (at 33 m the hole has the rover), or a
  //               pass along a chord that clears the centre by 55 m
  //   gold   58   only a pass, on a chord within 42 m of the centre; the tyres let go at 35 m
  { id: 'blackhole.deep', zone: 'horizon', title: 'How deep?', kind: 'score', unit: 'm', decimals: 1, medals: [58, 45, 25], roaming: true },
  // Seconds from the end of the count to the clamps closing (pack/dock.ts). REASONED, NOT DRIVEN:
  // a rehearsed run is about 5 s (two of them the spin-up); gold is a spin-up begun on the way
  // out, silver a clean first pass, bronze a few tries or a knock or two. `roaming`: the bay
  // lies outside the zone's disc.
  { id: 'blackhole.dock', zone: 'horizon', title: 'Match the spin', kind: 'time', runNoun: 'docking', medals: [8, 14, 30], roaming: true },
  // Score is orbits made round the hole in the one minute of a run (pack/orbit.ts), to a
  // hundredth. DRIVEN IN THE GAME (scripts/orbit.mjs, check 7), for the run's grip of 0.3 (the
  // tyres then hold 4.5 m/s² sideways, and 14 m/s holds a circle no nearer than 51.5 m) and its
  // boost (six tanks in the minute, each about a tenth of an orbit). The driven minutes: 1.82
  // at 70 m with no boost; 2.18 on the nearest circle with no boost; 2.48 and 2.52 some 8.5 m
  // outside it with boost (a stick, and a keyboard's presses of a fifth of a second); 2.61
  // within 5 m of it with boost on every refill, which no hand repeats. So:
  //   bronze 1.7   the whole minute held anywhere inside about 75 m
  //   silver 2.3   the nearest circle or thereabouts, and boost on some of the refills
  //   gold   2.5   near that circle with boost on nearly every refill: a keyboard can
  // `limit`: the run is ended by the clock, and the panel shows the time left. `roaming`: the
  // course is the dive's, outside the zone's disc. `ghost`: the best run goes round with the
  // next (if the grip or the boost's push change after a run has been kept, `course` goes up
  // by one, so that a ghost of the old tyres is dropped; marks that move leave it fair). Appended, never inserted:
  // the first entry is read as the dive.
  { id: 'blackhole.orbit', zone: 'horizon', title: 'Hold an orbit', kind: 'score', unit: 'orbits', unitOne: 'orbit', decimals: 2, medals: [2.5, 2.3, 1.7], limit: 60, roaming: true, ghost: { course: 1 } },
];
