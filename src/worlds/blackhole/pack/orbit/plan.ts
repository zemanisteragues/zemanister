/**
 * HOLD AN ORBIT ('blackhole.orbit'): where the run stands, every number it is driven by and
 * every word it says. A leaf of the pack: orbit.ts (what happens) and orbit/law.ts (the hold
 * law and its status lines) read it, port.ts reads the pad's spot for the pier-head signpost,
 * and it reads layout.ts and time.ts alone. The title and the medals are the world's data
 * (places.ts).
 *
 * WHERE (metres from the hole's axis; bearings in degrees clockwise from north):
 *   the pad    102 m out on bearing 165, which is 26.4 m east and 98.5 m south of the centre:
 *              just outside the Safe Line, 28 m from the dive's pad and 15 m past the east
 *              clock, in plain sight from the pier's head, and inside the ground the dive's
 *              course keeps bare (104 m). It has no collider: a dive that comes out over the
 *              line there rolls over it.
 *   the mark   94 m out on the same bearing: 6 m inside the line, nose along it the way the
 *              disc turns (anticlockwise seen from above, the hole on the rover's left) and
 *              8 degrees inward of that. A rover that never steers stays inside the line for
 *              about five seconds from there: nobody loses the run in its first second.
 *   the course everything inside the Safe Line, which is the dive's course and is kept bare
 *              by the world's data. The run is over 0.6 m outside the line, as a dive is.
 * It stands no post of its own: the signpost at the pier's east corner (port.ts) carries a
 * board to this pad and one to the dive's.
 *
 * WHY THESE NUMBERS is said at each. THREE OF THEM ARE THE ORCHESTRATOR'S TO SET from driven
 * runs before the owner drives (scripts/orbit.mjs; `debug.tune` of orbit.ts tries values
 * without a rebuild): `grip`, `bite` and `jet`. All of them are FROM A REPLICA OF THE WHEELS
 * (the physics library run alone with the rover's own numbers), NOT DRIVEN IN THE GAME.
 *
 * RULES KEPT. No three, no systems, nothing per frame: constants and strings made once. No
 * word here is about the owner: all of it is the site's own copy.
 *
 * No DEBUG of its own: orbit.ts shows these numbers at work (`debug.law`, `debug.spots`).
 */
import { onBearing } from '../layout';
import { span } from '../time';

/** The activity, as the world's data names it; the one name of the system, of its place and of the pad's prompt; and the riding offer's. */
export const ORBIT_ID = 'blackhole.orbit';
export const SYSTEM_ID = 'blackhole:orbit';
export const AGAIN_ID = 'blackhole:orbit-again';

const DEG = Math.PI / 180;

export const ORBIT = {
  /** Seconds a run lasts where the data says nothing (`ActivityDef.limit` is the same 60): two and a half laps at the flat-out limit. */
  seconds: 60,
  /**
   * The share of the world's tyre grip a run drives on (`RoverApi.setGrip`, every fixed step of
   * a run). 0.3 leaves 4.5 m/s² sideways (0.3 x slip 1.5 x gravity 10), about the ice of
   * Uranus: flat out (14 m/s) then holds a circle no nearer than 51.5 m, boost (22 m/s) holds
   * to the lip. RULE: decided by the KEYBOARD driver of the script's check 4b, not by the stick:
   * with presses of 0.20 s it must hold 8.5 m outside the flat-out limit for 30 s. If it
   * cannot: 0.4 (6.0 m/s²; flat out to 46.4 m; medals 2.8 / 2.6 / 1.8), if it holds 54.9 m
   * there. 0.2 (3.0 m/s²; flat out to 59.0 m, boost stops 3 m short of the lip; medals
   * 2.3 / 2.15 / 1.8) is the owner's to ask for.
   */
  grip: 0.3,
  /**
   * What the game's tyres hold over what the rule `slip x gravity` says they hold. RULE: set by
   * check 5a(i), the radius r at which a flat-out rover first slides:
   * bite = (pull(r) - 14² / r) / 4.5. Never from a check that works the throttle: while the
   * engine pulls, the tyres hold less, by how hard it pulls. 1.0 on the replica. DRIVEN: the
   * game's tyres first slid at 50.9 m, which is 1.05. It stays 1 by choice: the lit ring then
   * lies 0.6 m outside the circle where they let go, on the side that keeps a rover out, and
   * every number scripts/orbit.mjs judges was written for 1.
   */
  bite: 1,
  /** The share of the pulls' lever that a run takes out (the torque that turns the nose inward): 1 is all of it; 0.5 if the run feels unpulled. */
  trim: 1,
  /**
   * m/s² the boost pushes the chassis itself along its nose in a run, fading to nothing over
   * the last 3.2 m/s under the boost's top speed. RULE: checks 5a(ii) and 6. If with 0 the
   * boost gives 6 m/s² or more along the nose at 0.8 m/s of slide: 0 (the wheels deliver it
   * after all). If with 6 the rover is not outside 52 m again before the tank is empty from
   * 3 m inside the flat-out limit: 8.
   */
  jet: 6,
  /** Seconds over which the tyres bite again after a run that ended with the rover still driving on the disc: a snap from 4.5 to 15 m/s² in a slide would jolt. */
  ease: 0.5,
  /** Out of the orbit means this far outside the Safe Line, metres: the dive's own margin. */
  out: 0.6,
  /** Under this many orbits made (36 degrees) a run is no result: it is cancelled, not kept. */
  least: 0.1,
  /** Radians round the hole at which the run's sense is fixed: after that only the way it began counts. */
  latch: 0.2,
  /**
   * The pad: where it stands, how near the rover has to be for its prompt, and its ring's
   * radius, metres. Its prompt reaches in to 99 m and a run goes on out to 100.6 m (`out`):
   * orbit.ts takes the pad out of play from the count to the run's end.
   */
  pad: { bearing: 165, radius: 102, reach: 3, ring: 1.9 },
  /** The mark: where a run starts, and how far its nose points inward of the line it stands on, radians. */
  mark: { bearing: 165, radius: 94, inward: 0.14 },
  /** "Orbit again": how long it is offered, seconds, and how near something has to be to take the interact key from it, metres. The dive's. */
  again: { seconds: 45, radius: 4.5 },
  /**
   * The lit ring on the disc: its least half width, metres, and the distance outside it from
   * which the rover's nearness starts to widen it (to twice that on the ring); how fast its
   * radius follows the speed and how fast it comes and goes, 1/s (up in 0.4 s); and its pulse
   * while the rover slips in, Hz, down to this share of its strength.
   */
  ring: { half: 0.3, close: 6, ease: 8, fade: 2.5, pulse: 3, low: 0.45 },
  /**
   * Slipping in: on with the rover this far inside its limit, metres, and its radius falling
   * faster than this, m/s; off this far outside it, or the radius rising that fast, or the
   * rover standing: slower than `still` m/s over the ground, round the hole and along the
   * radius both (half of `falling`, so that the two do not chatter; the rover's own parking
   * hold takes one that coasts under 0.5 m/s and keeps it at nothing). A stopped rover is not
   * slipping, however it came to stop: without `still` one that had slipped or driven in and
   * then stood kept the word and the pulse for as long as it stood. `shake`: what the view is
   * given when a slide begins.
   */
  slip: { inside: 0.5, falling: 0.3, still: 0.15, shake: 0.25 },
  /** Where the chase view rests in a run, degrees of elevation about the rover: 10 over the rig's own, so that the ring ahead is seen a little more from above. */
  rest: 27,
  /**
   * The ear's guide: within `from` metres of the limit the two tuning tones sound at `level`,
   * the station's at `tone` (the tuner's own measure: 357 Hz) and the set's `gain` Hz above it
   * for every metre of margin, `most` at the most. They stop beating on the ring.
   */
  beat: { from: 12, gain: 0.5, most: 6, level: 0.14, tone: 0.35 },
  /** The time, for whoever cannot see the panel: a split when this many seconds are left, and the count's tick on each of the last few. */
  said: { thirty: 30, ten: 10, ticks: 3 },
  /** The need table of the hold law: from the disc's inner edge to the Safe Line, every half metre (133 entries). */
  table: { from: 34, to: 100, step: 0.5 },
} as const;

const PAD_AT = onBearing(ORBIT.pad.bearing, ORBIT.pad.radius);
const MARK_AT = onBearing(ORBIT.mark.bearing, ORBIT.mark.radius);
/** The pad, in the scene. */
export const PAD = { x: PAD_AT.x, z: PAD_AT.z } as const;
/** The mark, in the scene: the heading that runs with the disc on that bearing is a quarter turn less the bearing, and a left turn (the hole's side) is added to it. */
export const MARK = { x: MARK_AT.x, z: MARK_AT.z, heading: Math.PI / 2 - ORBIT.mark.bearing * DEG + ORBIT.mark.inward } as const;

/** What the pad, the count, the notices and the ends say. */
export const WORDS = {
  label: 'Tracing the orbits',
  prompt: 'Start the orbit',
  again: 'Orbit again',
  card: 'One minute round the hole. For the run the rover rides light on its wheels, so the tyres only just bite: what keeps it out is going round. The lit ring is the nearest circle your speed can hold. Faster pulls it in; slower lets it out past you. If it passes you, point the nose out and boost. Every orbit counts, and the near ones are the quick ones.',
  tags: ['Scored', 'Orbits'],
  best: 'Your best',
  unset: 'Not set yet',
  /** On the mark, through the count. */
  ready: 'Go round the hole. The nearer, the faster you must go',
  /** Once a visit, at the first GO. */
  ring: 'The ring is as near as your speed will hold. Boost pulls it in.',
  thirty: 'Thirty seconds left',
  ten: 'Ten seconds left',
  /** Why a run ended without a result. */
  none: 'No orbit made',
  left: 'Left the orbit',
  horizon: 'Crossed the horizon',
  reset: 'Rover reset',
  recalled: 'Rover recalled',
  aboard: 'Went aboard',
  elsewhere: 'Start it from the pad',
  closed: 'The orbit closed',
  failed: 'The orbit failed',
} as const;

/** The split of each whole orbit: made once (a minute on boost at the lip is six). */
export const ORBITS: readonly string[] = Array.from({ length: 13 }, (_line, n) => `Orbit ${n}`);

/** The words of the status line under the score (orbit/law.ts joins them to a radius and a speed, once). */
export const STATUS = {
  /** Where the tyres hold a rover at any speed. */
  holds: 'the tyres hold here: go nearer',
  /** Where the engine's own top speed holds. */
  go: 'go round at',
  /** Where only the boost's does. */
  boost: 'BOOST:',
  /** Where not even that does. */
  nothing: 'nothing holds here',
  slipping: 'SLIPPING IN',
} as const;

/** What a run that ended on the disc is told, as a dive is: its minute by the rover's own clock and by the station's. */
export function endedLine(inHere: number, outside: number): string {
  return `In here: ${span(inHere)}. Outside: ${span(outside)}.`;
}
