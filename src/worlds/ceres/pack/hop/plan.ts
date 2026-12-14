/**
 * THE STAIR OF ROCKS ('ceres.hop'): where its twelve rocks stand, every number of the law that
 * holds a rover among them, and that law as plain functions. A leaf of the pack: rocks.ts (what
 * is drawn), field.ts (the colliders, the two pushes and the state they read) and hop.ts (the
 * climb) read it; it reads the worlds' lattice and Ceres's feel and nothing else.
 *
 * WHAT IT IS. Twelve flat-crowned rocks climb from the ground inside Ceres's east rim, round
 * the north-east and up, to a broad rock 66 m over the north rim (the Lookout). The rover
 * stays a rover on wheels with Ceres's own hop; the stair adds only PUSHES. Inside the stream
 * of rocks Ceres's weight fades out between 1.5 and 11 m up; each crown has a weak gravity of
 * its own (2.4 m/s²) and keeps whatever stands on it or rolls off it; ONLY A HOP LETS GO, and
 * the rock the hop is going to then draws the rover across the gap, up past its lip and down
 * onto its crown. The throttle in the air drives the rover down that pull. A hop made away
 * from both neighbours drifts back. The way down is a fall the rover brakes, from a marked
 * lane on the Lookout. The stair never leaves Ceres's disc in plan: inside the radius nothing
 * is bent, carried, recalled or cancelled.
 *
 * WHERE (metres east and south of Ceres's centre; `top` is a crown's height over BASE, the
 * ground under rock 0, read once at build; a bearing is degrees north of east). Rock 1 stands
 * 91 m out on bearing 14 + TURN; rock 0 one link inward of it on the same bearing; rocks 2 to
 * 10 follow on the 91 m arc, each a chord of its two crowns and its gap further round; the
 * Lookout carries the arc on, 5 m further in. With TURN at 1.5:
 *
 *    #    east   south    top  crown   gap  step
 *    0   +76.0   -21.1    1.6    4.5              an outcrop on the ground, a ramp down its south side
 *    1   +87.7   -24.3    3.8    3.8   3.8   2.2  an outcrop, a pillar to the ground
 *    2   +84.0   -34.9    6.2    3.6   3.8   2.4  the first that floats
 *    3   +78.3   -46.4   11.4    3.6   5.6   5.2  the first that Ceres has let go of
 *    4   +70.3   -57.7   18.2    3.5   6.8   6.8
 *    5   +60.8   -67.7   25.0    3.5   6.8   6.8
 *    6   +49.8   -76.2   31.8    3.6   6.8   6.8
 *    7   +37.7   -82.8   38.6    3.3   6.9   6.8  the small one
 *    8   +24.9   -87.5   45.4    3.5   6.8   6.8
 *    9   +11.3   -90.3   52.2    3.6   6.8   6.8
 *   10    -2.7   -91.0   59.0    3.6   6.8   6.8
 *   11   -17.6   -84.2   66.0    6.0   6.8   7.0  the Lookout
 *
 * the start pad at (+76.0, -8.1), the board beside it at (+81.2, -9.6), the foot of the way
 * down at (-5.3, -77.5).
 *
 * WHY THE FOOT IS TURNED, AND ITS RAMP SWUNG SOUTH. The plan drew the stair at TURN 0 with the
 * ramp on rock 0's west side and the pad at (+63.6, -19.1). The ground as it was measured
 * (the build's own base measurements: Ceres's craters and a 5 m grid of heights) says no:
 *  - a crater 6.5 m in radius lies at (+61.4, -19.9), 2.3 m from where that pad was to stand,
 *    with the ramp's foot in its bowl. No turn that the exhibits allow (-0.7 to +2.2 degrees:
 *    rock 0 comes within 32 m of "teams" one way, the foot of the way down within 31 m of the
 *    hall the other) moves the pad out of it: that would take eleven degrees. So the ramp, the
 *    pad and the board stand on rock 0's SOUTH side instead, which is also the side the
 *    visitor comes from (the teams exhibit is 22 m south-south-west of the pad): 2.9 crater
 *    radii from the nearest bowl, on ground within 0.05 m of BASE.
 *  - the ground under rock 1 stood 0.63 m over BASE (a swell east of the foot), more than the
 *    0.6 m the low hops were stepped with. Turned 1.5 degrees, rocks 1, 2 and 3 stand over
 *    ground +0.49, +0.21 and -0.38 m off BASE (reckoned from the grid), every rock is 32.8 m
 *    or more from an exhibit's centre and the foot of the way down 31.6 m from the hall's.
 * Everything but the ramp's direction turns with TURN as one rigid piece, so no gap, step or
 * clearance inside the stair changes. `verifyPlan` says at build, against the ground as it
 * then is, whether any of this has stopped being true.
 *
 * WHY THESE NUMBERS is said at each. ALL OF THEM ARE RECKONED, NOT DRIVEN: they come from
 * arithmetic on the rover's own numbers and from a model of this law stepped at 60 Hz with the
 * rover's hull held level against the rocks. Lips are where the game will differ (a wheel over
 * an edge, a belly on a rim). The first thing to change if a hop scrapes a lip is a GAP (wider)
 * or a STEP (lower), here; never a crown (a wider crown narrows the gap) and not the pull.
 * Whoever moves a rock or retunes the law adds one to the activity's `ghost.course`.
 *
 * RULES KEPT. No three, no context, nothing per frame but arithmetic on plain objects the
 * caller owns: nothing here allocates once the module is loaded, but `verifyPlan` and
 * `strayField`, which run once at build. No word here is about the owner.
 *
 * No DEBUG of its own: hop.ts shows these numbers at work (`debug.plan`, `debug.field`).
 */
import { CENTERS } from '../../../layout';
import { FEEL } from '../../feel';

const [CX, CZ] = CENTERS.ceres;
const DEG = Math.PI / 180;
/** Ceres's own gravity, as a positive number (def.ts says -4.5; `verifyPlan` compares). */
const GRAVITY = 4.5;

/** The activity, as the world's data names it; and the place that builds what the stair does (never asleep while Ceres is). */
export const HOP_ID = 'ceres.hop';
export const HOP_SITE = { id: 'ceres:hop', center: [CX + 48, CZ - 62] as const, radius: 74, wake: 0 } as const;

/**
 * Degrees the whole stair is turned along its arc from where the plan drew it (rock 1 on
 * bearing 14), towards the north. Chosen from the measured ground: see the header. The
 * exhibits leave -0.7 to +2.2 (the foot of the way down comes within 31 m of the hall beyond).
 */
export const TURN = 1.5;

/** The arc the upper rocks stand on, metres from Ceres's centre; how far inside it the Lookout stands; the bearing the plan drew rock 1 on. */
const ARC = 91;
const LOOKOUT_IN = 5;
const FOOT_BEARING = 14;

export interface HopRock {
  /** The crown's middle, scene coordinates. */
  readonly x: number;
  readonly z: number;
  /** The same in metres east and south of Ceres's centre, as the plans write it. */
  readonly east: number;
  readonly south: number;
  /** The crown's height over BASE, and the radius of its flat top. */
  readonly top: number;
  readonly crown: number;
  /** Clear metres between this crown's edge and the edge of the one below; how much higher it stands. 0 for rock 0. */
  readonly gap: number;
  readonly step: number;
  /** How far under its plane the rock comes to a point; for one that stands, how far it runs into the ground. */
  readonly depth: number;
  /** An outcrop that runs down into the ground (rocks 0 and 1); the others float. */
  readonly stands: boolean;
}

/**
 * [top, crown, gap, depth, stands]. GAPS AS WIDE AS THE STEPS ARE TALL: a hop leaves at
 * 5.37 m/s straight up whatever the run-up, a run-up gives 3 to 6 m/s and the hull reaches
 * 1.30 m ahead of the body, so the wheels must be over the next plane before the nose is near
 * its lip (stepped from 1 to 6 m/s: from rock 2 up the hull is never nearer than 1.1 m to the
 * next rock while its wheels are under that rock's plane). THE TWO LOW STEPS ARE CERES'S OWN:
 * the hop reaches 3.2 m at Ceres's full weight and they are 2.2 and 2.4 m. THE LOOKOUT AT 66 m
 * puts the resting lens over the far-cull's 70 m line, so all of Ceres is drawn from it.
 */
const TABLE: readonly (readonly [number, number, number, number, boolean])[] = [
  [1.6, 4.5, 0, 2.5, true],
  [3.8, 3.8, 3.8, 2.5, true],
  [6.2, 3.6, 3.8, 2.8, false],
  [11.4, 3.6, 5.6, 3.0, false],
  [18.2, 3.5, 6.8, 3.3, false],
  [25.0, 3.5, 6.8, 3.6, false],
  [31.8, 3.6, 6.8, 3.1, false],
  [38.6, 3.3, 6.9, 2.9, false],
  [45.4, 3.5, 6.8, 3.4, false],
  [52.2, 3.6, 6.8, 3.2, false],
  [59.0, 3.6, 6.8, 3.5, false],
  [66.0, 6.0, 6.8, 4.6, false],
];

function layOut(): HopRock[] {
  const rocks: HopRock[] = [];
  const at = (index: number, radius: number, bearing: number): void => {
    const [top, crown, gap, depth, stands] = TABLE[index];
    const east = radius * Math.cos(bearing * DEG);
    const south = -radius * Math.sin(bearing * DEG);
    rocks[index] = { x: CX + east, z: CZ + south, east, south, top, crown, gap, step: index === 0 ? 0 : top - TABLE[index - 1][0], depth, stands };
  };
  let bearing = FOOT_BEARING + TURN;
  // Rock 0 one link inward of rock 1 on its bearing: the first of the eleven links is spent radially, in the pocket of open ground between "teams" and "why".
  at(0, ARC - (TABLE[0][1] + TABLE[1][2] + TABLE[1][1]), bearing);
  at(1, ARC, bearing);
  for (let i = 2; i < TABLE.length - 1; i++) {
    bearing += (2 * Math.asin((TABLE[i - 1][1] + TABLE[i][2] + TABLE[i][1]) / (2 * ARC))) / DEG;
    at(i, ARC, bearing);
  }
  const last = TABLE.length - 1;
  const inner = ARC - LOOKOUT_IN;
  const chord = TABLE[last - 1][1] + TABLE[last][2] + TABLE[last][1];
  bearing += Math.acos((ARC * ARC + inner * inner - chord * chord) / (2 * ARC * inner)) / DEG;
  at(last, inner, bearing);
  return rocks;
}

export const ROCKS: readonly HopRock[] = layOut();
/** The Lookout's index, which is also how many rocks there are to climb to: "Rock 5 of 11". */
export const LOOKOUT = ROCKS.length - 1;

/** A direction on the ground that turns with the stair: `bearing` degrees north of east where the plan drew it. Scene axes: x east, z south. */
function turned(bearing: number): { x: number; z: number } {
  return { x: Math.cos((bearing + TURN) * DEG), z: -Math.sin((bearing + TURN) * DEG) };
}

/**
 * The painted lane on the Lookout, the way down: 3.2 m wide, from the crown's middle to its
 * lip, 60 degrees east of south where the plan drew it. `x`, `z`: the way it runs. A rover
 * that leaves the Lookout within `half` metres of its middle line, at least `from` metres out
 * along it and moving outward at more than `slow` m/s, is leaving: the rocks let it go.
 */
const LANE_WAY = turned(-30);
export const LANE = { x: LANE_WAY.x, z: LANE_WAY.z, half: 1.6, from: 3, slow: 0.05 } as const;

/**
 * The cairn with the beacon: 20 degrees west of south where the plan drew it, `inset` metres
 * in from the lip, on the south side so that whoever drives to it faces the disc. `x`, `z`:
 * where it stands (scene). `reach`: how near the rover has to be for its prompt.
 */
const CAIRN_WAY = turned(-110);
const CAIRN_INSET = 1.4;
const CAIRN_OUT = ROCKS[LOOKOUT].crown - CAIRN_INSET;
export const CAIRN = {
  x: ROCKS[LOOKOUT].x + CAIRN_WAY.x * CAIRN_OUT,
  z: ROCKS[LOOKOUT].z + CAIRN_WAY.z * CAIRN_OUT,
  inset: CAIRN_INSET,
  height: 1.1,
  across: 1.6,
  reach: 3.4,
} as const;

/**
 * The drop, the way down. Its axis stands `outside` metres beyond the lane's end. While the
 * rover is leaving, Ceres has it back and the rover brakes its own fall to `speed` m/s
 * (`calm` under reduced motion); sideways it is slowed at `drag` a second and, more than `free`
 * metres from the axis, drawn to it at `spring` m/s² a metre. Stepped: 66 m in 11.9 s (13.6 s
 * after a hop out), down within 3 m of the axis whatever the speed it left at (0.5 to 6 m/s,
 * 40 degrees either side). Without the brake the same fall lands at 24 m/s.
 */
const DROP_BEYOND = 8;
const DROP_OUT = ROCKS[LOOKOUT].crown + DROP_BEYOND;
export const DROP = {
  x: ROCKS[LOOKOUT].x + LANE.x * DROP_OUT,
  z: ROCKS[LOOKOUT].z + LANE.z * DROP_OUT,
  outside: DROP_BEYOND,
  speed: 6,
  calm: 4,
  free: 3,
  spring: 1.2,
  drag: 0.6,
} as const;

/**
 * The foot: rock 0's ramp (its tongue), the start pad beyond the ramp's foot and the board
 * beside the pad. The ramp runs DUE SOUTH from rock 0 (`x`, `z`: its way; it does not turn
 * with the stair: see the header). It is `length` metres long from the crown's nominal edge
 * and `half` metres to either side; its foot row follows the ground and is carried on `sunk`
 * metres under it; it starts `lead` metres inside the lip's straight edge, `under` metres
 * below the crown, so no wheel finds a crack. (`lead` is as deep as it is for the ramp's side
 * walls: rock 0's own wall narrows under its lip, and where the side walls stand it is about
 * half a metre inside that edge at the ground. Begun nearer the lip than that, they left a
 * strip open beside the rock through which the hollow ramp was seen into. Reckoned, not
 * driven.) Steeper than `steep` is a recorded failure (it is 0.28 on level ground). The pad
 * lies `pad` metres beyond the foot; the board `aside` metres east of the pad and `back`
 * metres towards the rock.
 */
const FOOT_WAY = { x: 0, z: 1 } as const;
const TONGUE = { length: 5.5, half: 1.7, sunk: 0.4, lead: 0.7, under: 0.02, steep: 0.35, pad: 3 } as const;
const FOOT_OUT = ROCKS[0].crown + TONGUE.length;
const BOARD = { aside: 5.2, back: 1.5 } as const;
export const FOOT = {
  x: FOOT_WAY.x,
  z: FOOT_WAY.z,
  tongue: TONGUE,
  /** The middle of the ramp's foot row, the pad and the board, scene coordinates. */
  footX: ROCKS[0].x + FOOT_WAY.x * FOOT_OUT,
  footZ: ROCKS[0].z + FOOT_WAY.z * FOOT_OUT,
  padX: ROCKS[0].x + FOOT_WAY.x * (FOOT_OUT + TONGUE.pad),
  padZ: ROCKS[0].z + FOOT_WAY.z * (FOOT_OUT + TONGUE.pad),
  boardX: ROCKS[0].x + FOOT_WAY.x * (FOOT_OUT + TONGUE.pad - BOARD.back) + FOOT_WAY.z * BOARD.aside,
  boardZ: ROCKS[0].z + FOOT_WAY.z * (FOOT_OUT + TONGUE.pad - BOARD.back) - FOOT_WAY.x * BOARD.aside,
} as const;

/**
 * Ground of the stair's own that lamps, rocks, plants and roaming Ushers keep off (the pack's
 * KEEP): 13 m round the point midway between rock 0 and its pad (rock 0, its ramp, the pad and
 * the board), 6.5 m round rock 1's pillar, 8 m round the foot of the way down.
 */
export const HOP_KEEP: readonly { readonly center: readonly [number, number]; readonly radius: number }[] = [
  { center: [(ROCKS[0].x + FOOT.padX) / 2, (ROCKS[0].z + FOOT.padZ) / 2], radius: 13 },
  { center: [ROCKS[1].x, ROCKS[1].z], radius: 6.5 },
  { center: [DROP.x, DROP.z], radius: 8 },
];

/**
 * Every number of the law. Lengths in metres, accelerations in m/s², rates per second.
 * RECKONED, NOT DRIVEN (see the header).
 */
export const HOP = {
  /** The body's centre over what its wheels stand on (vehicle/tuning.ts: rideHeight). */
  ride: 0.86,
  /** Ceres's own gravity, which the law takes off. */
  gravity: GRAVITY,
  /** What a hop leaves at, straight up, whatever the run-up: the rover's own, from Ceres's weight and its feel's apex. 5.37 m/s. */
  launch: Math.sqrt(2 * GRAVITY * FEEL.hopApex),
  /**
   * HOW MUCH CERES HAS LET GO (H). The wheels' height over Ceres's ground from which its hold
   * fades and over how many metres it is gone (1.5 to 11 m up); the plan distance from the
   * chain's axis inside which that is whole and over how many more it ends (a tube 16 m wide,
   * gone by 22 m). An ordinary hop right under the first rocks (wheels at most 3.2 m up) is 8%
   * lighter at its top; at the nearest exhibit (33 m from the axis) it feels nothing.
   */
  fade: { from: 1.5, over: 9.5, tube: 16, tubeOver: 6 },
  /**
   * HOW FAR THE ROCKS REACH (W): as H inside the tube, and for a rover more than `from` metres
   * up (whole `over` metres higher) they go on reaching out to `tube` metres (gone `tubeOver`
   * further): a rover thrown out to where the lift is fading is still being brought back.
   * (With the pulls cut off where the lift ends, three of 2,593 thrown-in starts fell out.)
   */
  reach: { from: 8, over: 5, tube: 30, tubeOver: 10 },
  /**
   * A CROWN'S OWN GRAVITY, 53% of Ceres's: what a rover weighs on a high crown. The tyres
   * follow the load by themselves (slip 1.6 x 2.4 = 3.8 m/s² sideways, 6.5 along the heading,
   * still over the engine's 5). It is whole within `inside` metres of the crown's edge and
   * gone `outside` metres beyond it; from the plane (`under` metres of grace below it) to
   * `whole` metres above the standing height, gone by `gone`. (The model fades it over the
   * last metre INSIDE the edge, which leaves the rover light where it runs up to hop. The
   * other way, to try if catches allow: `inside: 0, outside: 0.6`.) If 2.4 drives badly (it is
   * under the range the wheels were proven in), raise it towards 3.5.
   */
  crown: { gravity: 2.4, inside: 1, outside: 0, under: 0.3, whole: 2.5, gone: 6 },
  /** A crown's seat: where the body's centre is drawn to, this far over its standing height. */
  seat: 0.3,
  /**
   * The wheels stand on a crown: the body within its radius and `slack` in plan, the wheels
   * within `plane` metres of its plane (the crown already under them: down to `dip` metres
   * under it). WHY 0.9: the rover's last axle stands 0.86 m behind its body
   * (vehicle/tuning.ts: halfBase), so while two wheels are still on a crown the body is never
   * further out than the radius and that. (At 0.3 the crown was forgotten before the wheels
   * had left it: a roll off the Lookout's lane began no way down, a roll off any edge left no
   * tether, and a hop pressed late was made by the rover and not heard here.) No two crowns
   * come within 3.8 m of each other, so none is taken for its neighbour. Stepped with the
   * rover's wheel numbers in the physics library alone. Reckoned, not driven. WHY `dip`: the
   * same stepping, not the game, showed what `slack` does not mend. Creeping over a lip at
   * under about 1 m/s the belly rides the lip and the body sinks 0.86 x (1 - cos t + sin t) m
   * with two wheels still on (t: how far the nose has dipped): 0.5 m at 28 degrees, 1.0 m at
   * 52. Held to `plane`, the crown was forgotten there instead, with the same three losses.
   * It is for the crown the wheels have not left: a landing is taken within `plane`. Kept
   * under the 1.3 m or so of a rover standing nose-down off rock 0 with its front wheels on
   * Ceres's ground, which has left. Reckoned, not driven. Wheels that are off a crown for
   * less than `blink` seconds and back on the same one (a bounce on landing, a wheel over a
   * lip) have not flown: nothing is announced for it.
   */
  on: { slack: 0.9, plane: 0.5, dip: 1.0, blink: 0.2 },
  /**
   * A HOP: heard with the wheels on a crown or within `coyote` seconds of leaving it (the
   * rover's coyote time, 0.1 s, and a step to spare). It goes to the LOWER neighbour if the
   * rover moves within `cone` degrees of the way to it at more than `speed` m/s, otherwise to
   * the next rock up. It lives until a landing, or `life` seconds: after that the nearest
   * crown has the rover, which is the rock it left for a hop made away from both neighbours.
   * WHY 3.5: the last link, rock 10 to the Lookout, is 16.4 m in plan from middle to middle
   * where the others are 14.0 at the most: at 3 s a hop from rest on rock 10 was still nearer
   * the seat it had left (0.25 m behind the crown's middle was enough) and was given back to
   * it as a miss. Stepped at 3.5: from rest it lands from up to 1.5 m behind rock 10's middle
   * and from anywhere on rocks 3 to 9; a hop made away from both neighbours still comes back
   * in 8.2 to 8.4 s. Reckoned, not driven.
   */
  hop: { coyote: 0.15, cone: 45, speed: 1, life: 3.5 },
  /** A rover that left a crown WITHOUT a hop is that crown's until it lands, or is this far from its seat (something else threw it). */
  tether: 14,
  /** With no hop and no tether the nearest seat holds, and changes only for one nearer by this much. */
  nearer: 1.5,
  /**
   * THE AIM. The holder's seat when the wheels are `seat` metres or more above its plane, or
   * anywhere over its crown above the plane. `beside` or less above the plane (beside the rock
   * or under it): a point `over` metres above the standing height and `outside` metres outside
   * the crown's edge on the rover's own side. Between the two, blended. So a rover is drawn
   * out from under a rock, up and round the lip, never into the flank, and the blend has no
   * place where the aim is where the rover already is.
   */
  aim: { seat: 0.6, beside: 0.1, over: 0.9, outside: 2.6 },
  /**
   * THE PULL towards the aim: `far` m/s² far off, `far + near` within `nearFrom - nearOver`
   * metres of the seat (none of `near` from `nearFrom`), a spring inside `spring` metres. THE
   * DRAG on a rover in the air: `drag` a second far off, `drag + nearDrag` near. A rover
   * rising towards its holder (below the seat's height) is not dragged vertically, so a hop
   * keeps what it was given; one rising above the seat's height is dragged at `over` a second,
   * so the hop that overshoots is caught 1.5 to 2 m over the crown. `wheels`: the share of the
   * pull felt on wheels on a crown (at most 1.0 m/s² towards the middle: a tug, a quarter of
   * what the parking brake holds), where there is no drag.
   */
  pull: { far: 2.2, near: 1.8, spring: 2, nearFrom: 10, nearOver: 6, drag: 0.6, nearDrag: 1.0, over: 4, wheels: 0.25 },
  /** THRUST: the throttle past `from`, in the air with a holder, multiplies the pull by `gain` (2.2 to 4.0 m/s² more). The drag is not doubled with it (doubled, a thrusting hop landed later than a plain one). */
  thrust: { gain: 2, from: 0.1 },
  /** The tube: more than `from` metres from the axis in plan, `spring` m/s² a metre back towards it. */
  tube: { from: 12, spring: 1.2 },
  /** The rim: more than `from` metres from Ceres's centre, `spring` m/s² a metre inward (the radius is 110: the bend's weight stays 0). */
  rim: { from: 98, spring: 1.5 },
  /**
   * THE RESCUE: in the air, slower than `slow` m/s for `after` seconds (lying on a lip):
   * `up` m/s² up and `toward` towards the aim for `lasts` seconds. `most` of them inside
   * `within` seconds with no landing: the rover is put back on the crown it last stood on.
   */
  rescue: { slow: 0.4, after: 1, up: 3, toward: 2, lasts: 0.8, most: 3, within: 12 },
  /**
   * THE NET BELOW ROCK 3, where the rescue is too weak (it is times W: 0.15 at rock 1) and the
   * rover's own "hung up" rule (2.5 s) would recall it to the Commons' spawn, 130 m away: off
   * its wheels, slower than `slow` m/s and `spin` rad/s for `after` seconds, within `reach`
   * metres in plan of the axis from rock 0 to rock `top` and more than `over` metres over the
   * ground: stood on the crown it last stood on if that was no higher than rock `last` within
   * the last `fresh` seconds, else at the ramp's foot.
   */
  net: { slow: 0.4, spin: 0.4, after: 1.8, reach: 8, over: 0.5, top: 3, last: 2, fresh: 60 },
  /** REDUCED MOTION: in the stream any speed over `speed` m/s is dragged down at `drag` a second on the excess, and the near drag is `near` times as strong. */
  calm: { speed: 4, drag: 4, near: 1.3 },
} as const;

/** What `verifyPlan` holds the plan to. */
export const LIMITS = {
  /** No rock nearer than this to an exhibit's centre (prompts ignore height; a rover that left a crown got 10 m from the axis, so 9.7 m outside an exhibit's 13 m disc). */
  exhibit: 32,
  /** No crown's middle further than `middle` from Ceres's centre, no lip further than `lip` (the rim's spring holds from 98). */
  middle: 92,
  lip: 95,
  /** A gap from rock 2 up: at least this, and this share of its step. A low gap: between these two. A low step: at most this. */
  gap: 5.4,
  gapOfStep: 0.95,
  low: [3.5, 4.2],
  lowStep: 2.4,
  /** Two crowns that are not neighbours may overlap in plan only this far apart in height. */
  apart: 12,
  /** The foot of the way down: no nearer than this to an exhibit's centre, than this to a crown's edge, no further than this from the centre. */
  dropExhibit: 31,
  dropEdge: 7,
  dropOut: 92,
  /** A crater must be further than this many of its radii from rocks 0 and 1 and the pad. */
  crater: 2,
  /** The ground under rocks 1, 2 and 3 against BASE. */
  ground: 0.6,
} as const;

/* ------------------------------------------------------------------ the law */

export interface Vec {
  x: number;
  y: number;
  z: number;
}

/**
 * What the two pushes read. STEPPED ELSEWHERE (field.ts, once a fixed step, just before the
 * rover's): a sample only reads it.
 */
export interface HopState {
  /** BASE: the scene height of the ground under rock 0. */
  base: number;
  /** The rock whose crown the wheels stand on, or -1; and the last such rock. */
  on: number;
  lastOn: number;
  /** A hop that lives: the rock it left and the rock it is going to; -1 and -1 when none does. */
  hopFrom: number;
  hopTo: number;
  /** The rock the wheels left without a hop (or with a hop that had nowhere to go), or -1. */
  tether: number;
  /** A hop on the Lookout that lets nothing go: its gravity is whole to any height over its crown and its pull is silent there. */
  own: boolean;
  /** In the drop: the rocks have let the rover go and Ceres takes it back, braked. */
  leaving: boolean;
  /** The one rock that pulls, or -1. */
  holder: number;
  /** The throttle drives the rover down the pull. */
  thrust: boolean;
  /** Seconds the rescue's lift still lasts. */
  rescue: number;
  /** Reduced motion. */
  calm: boolean;
}

export function freshState(): HopState {
  return { base: 0, on: -1, lastOn: -1, hopFrom: -1, hopTo: -1, tether: -1, own: false, leaving: false, holder: -1, thrust: false, rescue: 0, calm: false };
}

/** A smoothstep of a share already taken: 0 at or under 0, 1 at or over 1. */
function smooth(t: number): number {
  const c = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

/** H: how much Ceres has let go of a rover whose wheels are `h` metres over its ground, `rho` metres from the chain's axis in plan. 0 … 1. */
export function letGo(h: number, rho: number): number {
  return smooth((h - HOP.fade.from) / HOP.fade.over) * (1 - smooth((rho - HOP.fade.tube) / HOP.fade.tubeOver));
}

/** W: how much of the rocks' pulls reaches there. 0 … 1, never less than H. */
export function reach(h: number, rho: number): number {
  return Math.max(letGo(h, rho), smooth((h - HOP.reach.from) / HOP.reach.over) * (1 - smooth((rho - HOP.reach.tube) / HOP.reach.tubeOver)));
}

/** Where a point stands to the chain's axis (the polyline through the twelve crowns, in plan): how far, and the axis's nearest point. */
export interface AxisGap {
  rho: number;
  x: number;
  z: number;
}

/** The plan distance from (x, z) to the chain's axis between rocks `from` and `to` (default: all of it), written to `out`. */
export function axisGap(x: number, z: number, out: AxisGap, from = 0, to = LOOKOUT): AxisGap {
  let best = Infinity;
  for (let i = from; i < to; i++) {
    const a = ROCKS[i];
    const b = ROCKS[i + 1];
    const sx = b.x - a.x;
    const sz = b.z - a.z;
    const t = Math.min(1, Math.max(0, ((x - a.x) * sx + (z - a.z) * sz) / (sx * sx + sz * sz)));
    const nx = a.x + sx * t;
    const nz = a.z + sz * t;
    const d = (x - nx) * (x - nx) + (z - nz) * (z - nz);
    if (d < best) {
      best = d;
      out.x = nx;
      out.z = nz;
    }
  }
  out.rho = Math.sqrt(best);
  return out;
}

const GAP: AxisGap = { rho: 0, x: 0, z: 0 };
const AIM: Vec = { x: 0, y: 0, z: 0 };

/** S: how much of a crown's own gravity a rover at `p` has, 0 … 1: 1 over a crown, 0 beside every one, under them and high over them. */
export function crownShare(state: Readonly<HopState>, p: Readonly<Vec>): number {
  const C = HOP.crown;
  let share = 0;
  for (let i = 0; i < ROCKS.length; i++) {
    const rock = ROCKS[i];
    const dx = p.x - rock.x;
    const dz = p.z - rock.z;
    const edge = rock.crown + C.outside;
    const d2 = dx * dx + dz * dz;
    if (d2 >= edge * edge) continue;
    // The wheels' height over this crown's plane.
    const over = p.y - HOP.ride - (state.base + rock.top);
    if (over < -C.under) continue;
    const plan = 1 - smooth((Math.sqrt(d2) - (rock.crown - C.inside)) / (C.inside + C.outside));
    const height = state.own && i === LOOKOUT ? 1 : 1 - smooth((over - C.whole) / (C.gone - C.whole));
    share = Math.max(share, plan * height);
  }
  return share;
}

/**
 * PUSH A, the weight: vertical only, written to `out.y`. `h`: the wheels' height over Ceres's
 * ground under `p`. In a gap high up the rover weighs nothing; on a high crown 2.4 m/s²; on
 * rock 1 4.2, on rock 2 3.5. In the drop it is the brake: Ceres's weight is given back but
 * for what holds the fall to DROP.speed.
 */
export function weightAt(state: Readonly<HopState>, p: Readonly<Vec>, v: Readonly<Vec>, h: number, out: Vec): void {
  out.x = out.z = 0;
  if (state.leaving) {
    dropAt(p, v, state.calm, out);
    out.x = out.z = 0;
    return;
  }
  const H = letGo(h, axisGap(p.x, p.z, GAP).rho);
  out.y = H <= 0 ? 0 : (HOP.gravity - HOP.crown.gravity * crownShare(state, p)) * H;
}

/** Where rock `i` draws a rover at `p` to (see HOP.aim), written to `out`. */
export function aimOf(i: number, p: Readonly<Vec>, base: number, out: Vec): Vec {
  const rock = ROCKS[i];
  const plane = base + rock.top;
  const dx = p.x - rock.x;
  const dz = p.z - rock.z;
  const d = Math.hypot(dx, dz);
  // The wheels' height over the plane.
  const over = p.y - HOP.ride - plane;
  const seatY = plane + HOP.ride + HOP.seat;
  if (over >= HOP.aim.seat || (over >= 0 && d <= rock.crown)) {
    out.x = rock.x;
    out.y = seatY;
    out.z = rock.z;
    return out;
  }
  // Beside the rock or under it: a point outside its edge on the rover's own side. (Exactly on the axis no side is its own: outward from Ceres's centre.)
  const far = d > 0.05 ? d : Math.hypot(rock.x - CX, rock.z - CZ);
  const ux = d > 0.05 ? dx / d : (rock.x - CX) / far;
  const uz = d > 0.05 ? dz / d : (rock.z - CZ) / far;
  const share = Math.min(1, Math.max(0, (over - HOP.aim.beside) / (HOP.aim.seat - HOP.aim.beside)));
  const bx = rock.x + ux * (rock.crown + HOP.aim.outside);
  const by = plane + HOP.ride + HOP.aim.over;
  const bz = rock.z + uz * (rock.crown + HOP.aim.outside);
  out.x = bx + (rock.x - bx) * share;
  out.y = by + (seatY - by) * share;
  out.z = bz + (rock.z - bz) * share;
  return out;
}

/**
 * PUSH B, the pull: everything that draws the rover to a rock or keeps it in the stream,
 * written to `out`. `line`, where given, gets the pull towards the aim alone (with the
 * thrust, without the drag, the tube, the rim and the rescue): what a readout of "the pull"
 * means. In the drop it is the drag and the draw to the drop's axis.
 */
export function pullAt(state: Readonly<HopState>, p: Readonly<Vec>, v: Readonly<Vec>, h: number, out: Vec, line?: Vec): void {
  out.x = out.y = out.z = 0;
  if (line) line.x = line.y = line.z = 0;
  if (state.leaving) {
    dropAt(p, v, state.calm, out);
    out.y = 0;
    return;
  }
  axisGap(p.x, p.z, GAP);
  const W = reach(h, GAP.rho);
  if (W <= 0) return;
  const P = HOP.pull;
  const air = state.on < 0;
  const k = state.holder;
  // The Lookout's own hop: over its crown its pull is silent, and the hop comes down where it rose.
  const silent = k < 0 || (state.own && k === LOOKOUT && Math.hypot(p.x - ROCKS[LOOKOUT].x, p.z - ROCKS[LOOKOUT].z) <= ROCKS[LOOKOUT].crown);
  if (!silent) {
    const rock = ROCKS[k];
    const seatY = state.base + rock.top + HOP.ride + HOP.seat;
    aimOf(k, p, state.base, AIM);
    const ax = AIM.x - p.x;
    const ay = AIM.y - p.y;
    const az = AIM.z - p.z;
    const near = smooth((P.nearFrom - Math.hypot(rock.x - p.x, seatY - p.y, rock.z - p.z)) / P.nearOver);
    const pull = ((P.far + P.near * near) * (state.thrust ? HOP.thrust.gain : 1)) / Math.max(Math.hypot(ax, ay, az), P.spring);
    out.x = pull * ax;
    out.y = pull * ay;
    out.z = pull * az;
    if (line) {
      line.x = out.x * W;
      line.y = out.y * W;
      line.z = out.z * W;
    }
    if (air) {
      const drag = P.drag + P.nearDrag * near * (state.calm ? HOP.calm.near : 1);
      out.x -= drag * v.x;
      out.z -= drag * v.z;
      if (v.y <= 0) out.y -= drag * v.y;
      else if (p.y > seatY) out.y -= P.over * v.y;
    }
    if (state.rescue > 0) {
      const d = Math.max(Math.hypot(ax, ay, az), 1e-3);
      out.x += (HOP.rescue.toward * ax) / d;
      out.y += HOP.rescue.up + (HOP.rescue.toward * ay) / d;
      out.z += (HOP.rescue.toward * az) / d;
    }
  }
  if (GAP.rho > HOP.tube.from) {
    const back = (HOP.tube.spring * (GAP.rho - HOP.tube.from)) / GAP.rho;
    out.x += back * (GAP.x - p.x);
    out.z += back * (GAP.z - p.z);
  }
  const r = Math.hypot(p.x - CX, p.z - CZ);
  if (r > HOP.rim.from) {
    const inward = (HOP.rim.spring * (r - HOP.rim.from)) / r;
    out.x -= inward * (p.x - CX);
    out.z -= inward * (p.z - CZ);
  }
  if (state.calm && air) {
    const speed = Math.hypot(v.x, v.y, v.z);
    if (speed > HOP.calm.speed) {
      const slow = (HOP.calm.drag * (speed - HOP.calm.speed)) / speed;
      out.x -= slow * v.x;
      out.y -= slow * v.y;
      out.z -= slow * v.z;
    }
  }
  out.x *= W;
  out.y *= W;
  out.z *= W;
}

/**
 * The rock a hop from rock `i` is going to, for a rover moving at (vx, vz) on the level: the
 * lower neighbour if it moves towards it (HOP.hop), otherwise the next rock up; -1 on the
 * Lookout, which has none above it, for a hop that is not going down the stair.
 */
export function hopTo(i: number, vx: number, vz: number): number {
  if (i > 0) {
    const from = ROCKS[i];
    const lower = ROCKS[i - 1];
    const wx = lower.x - from.x;
    const wz = lower.z - from.z;
    const speed = Math.hypot(vx, vz);
    if (speed > HOP.hop.speed && vx * wx + vz * wz > Math.cos(HOP.hop.cone * DEG) * speed * Math.hypot(wx, wz)) return i - 1;
  }
  return i < LOOKOUT ? i + 1 : -1;
}

/** The rock whose seat is nearest to `p`, not counting rock `skip` (-1: none is skipped). */
export function nearestSeat(p: Readonly<Vec>, base: number, skip = -1): number {
  let best = -1;
  let least = Infinity;
  for (let i = 0; i < ROCKS.length; i++) {
    if (i === skip) continue;
    const d = seatGap(i, p, base);
    if (d < least) {
      least = d;
      best = i;
    }
  }
  return best;
}

/** Metres from `p` to rock `i`'s seat. */
export function seatGap(i: number, p: Readonly<Vec>, base: number): number {
  const rock = ROCKS[i];
  return Math.hypot(p.x - rock.x, p.y - (base + rock.top + HOP.ride + HOP.seat), p.z - rock.z);
}

/**
 * The drop, both pushes at once: `out.y` is the brake (push A's part: Ceres's weight given
 * back as the fall nears DROP.speed, which it settles at), `out.x` and `out.z` the drag and
 * the draw to the drop's axis (push B's).
 */
export function dropAt(p: Readonly<Vec>, v: Readonly<Vec>, calm: boolean, out: Vec): void {
  const fall = Math.max(0, -v.y) / (calm ? DROP.calm : DROP.speed);
  out.y = HOP.gravity * Math.min(1, fall * fall);
  out.x = -DROP.drag * v.x;
  out.z = -DROP.drag * v.z;
  const dx = DROP.x - p.x;
  const dz = DROP.z - p.z;
  const off = Math.hypot(dx, dz);
  if (off > DROP.free) {
    const draw = (DROP.spring * (off - DROP.free)) / off;
    out.x += draw * dx;
    out.z += draw * dz;
  }
}

/* ------------------------------------------------------------- the checks */

/** The ground as the build found it, for `verifyPlan`. */
export interface HopGround {
  /** The terrain's height at rocks 0, 1, 2 and 3 (the first is BASE). */
  readonly at: readonly number[];
  /** The ramp's slope as built. */
  readonly slope: number;
  /** Ceres's craters (scene coordinates). */
  readonly craters: readonly { readonly x: number; readonly z: number; readonly radius: number }[];
  /** Ceres's gravity, as a positive number. */
  readonly gravity: number;
}

/**
 * Everything about the plan that the build can find untrue, each as one line: against the
 * exhibits' centres (scene coordinates) and the ground as it is. Empty when the stair stands
 * as it was reckoned. The fix for a line about the ground is TURN; for one about a gap or a
 * step, the table.
 */
export function verifyPlan(exhibits: readonly (readonly [number, number])[], ground: HopGround): string[] {
  const wrong: string[] = [];
  const slack = 1e-6;
  const L = LIMITS;
  const gapTo = (x: number, z: number, list: readonly (readonly [number, number])[]): number => list.reduce((least, [ex, ez]) => Math.min(least, Math.hypot(x - ex, z - ez)), Infinity);

  ROCKS.forEach((rock, i) => {
    if (gapTo(rock.x, rock.z, exhibits) < L.exhibit) wrong.push(`rock ${i} stands nearer than ${L.exhibit} m to an exhibit`);
    const out = Math.hypot(rock.x - CX, rock.z - CZ);
    if (out > L.middle + slack || out + rock.crown > L.lip + slack) wrong.push(`rock ${i} stands too near Ceres's rim`);
    if (i === 0) return;
    const gap = Math.hypot(rock.x - ROCKS[i - 1].x, rock.z - ROCKS[i - 1].z) - rock.crown - ROCKS[i - 1].crown;
    if (i <= 2) {
      if (gap < L.low[0] - slack || gap > L.low[1] + slack) wrong.push(`the gap to rock ${i} is not one of Ceres's own hops`);
      if (rock.step > L.lowStep + slack) wrong.push(`the step to rock ${i} is higher than Ceres's own hop clears`);
    } else if (gap < L.gap - slack || gap < L.gapOfStep * rock.step - slack) {
      wrong.push(`the gap to rock ${i} is too narrow for its step: a nose would meet the lip`);
    }
    for (let j = 0; j < i - 1; j++) {
      const other = ROCKS[j];
      if (Math.hypot(rock.x - other.x, rock.z - other.z) < rock.crown + other.crown && Math.abs(rock.top - other.top) < L.apart) wrong.push(`rocks ${j} and ${i} overlap in plan`);
    }
  });

  if (gapTo(DROP.x, DROP.z, exhibits) < L.dropExhibit) wrong.push(`the foot of the way down is nearer than ${L.dropExhibit} m to an exhibit`);
  if (ROCKS.some((rock) => Math.hypot(DROP.x - rock.x, DROP.z - rock.z) - rock.crown < L.dropEdge - slack)) wrong.push('the way down passes too near a crown');
  if (Math.hypot(DROP.x - CX, DROP.z - CZ) > L.dropOut) wrong.push("the foot of the way down is too near Ceres's rim");

  for (const crater of ground.craters) {
    const reach = L.crater * crater.radius;
    if (Math.hypot(crater.x - ROCKS[0].x, crater.z - ROCKS[0].z) < reach) wrong.push('a crater lies under rock 0');
    if (Math.hypot(crater.x - ROCKS[1].x, crater.z - ROCKS[1].z) < reach) wrong.push('a crater lies under rock 1');
    if (Math.hypot(crater.x - FOOT.padX, crater.z - FOOT.padZ) < reach) wrong.push('a crater lies under the start pad');
  }
  for (let i = 1; i < ground.at.length; i++) {
    if (Math.abs(ground.at[i] - ground.at[0]) > L.ground) wrong.push(`the ground under rock ${i} is ${(ground.at[i] - ground.at[0]).toFixed(2)} m off the ground under rock 0`);
  }
  if (!(ground.slope <= TONGUE.steep)) wrong.push(`the ramp onto rock 0 is too steep (${ground.slope.toFixed(2)})`);
  if (Math.abs(ground.gravity - HOP.gravity) > slack) wrong.push("Ceres's gravity is not the one the law takes off");
  return wrong;
}

/** One stray of the belt around the stair: its middle (scene x and z, metres over BASE) and its size. */
export interface Stray {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
}

/** Where the strays may hang (see `strayField`). */
const STRAYS = {
  /** Bearings (degrees north of east, before TURN) and distances from Ceres's centre: the north-east quarter of the disc and a little either side, as the stair itself reaches. */
  bearing: [-5, 115],
  out: [30, 100],
  /** Metres over BASE, and their sizes. */
  height: [18, 95],
  radius: [0.8, 2.5],
  /** Never this near a crown's middle (a rover that left a crown got 13.8 m from one; its hull and the stray's own size are in the rest). */
  crown: 18,
  /** Never over an exhibit's disc (its radius), nor this near the drop's axis, nor nearer than this to another stray. */
  exhibit: 13,
  drop: 12,
  apart: 7,
} as const;

/** A fixed 0 … 1 from a number: the same strays on every visit. */
function hash(n: number): number {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
}

/**
 * The first `count` strays: rocks of 0.8 to 2.5 m hung between 18 and 95 m up over the
 * north-east of the disc, clear of every crown, every exhibit's disc and the way down, never
 * further than 100 m from the centre. One fixed sequence: a lower tier's are the first of a
 * higher tier's. Runs once, at build.
 */
export function strayField(count: number, exhibits: readonly (readonly [number, number])[]): Stray[] {
  const S = STRAYS;
  const strays: Stray[] = [];
  for (let n = 0; strays.length < count && n < 4000; n++) {
    const radius = S.radius[0] + (S.radius[1] - S.radius[0]) * Math.pow(hash(n + 0.1), 2);
    const bearing = (S.bearing[0] + (S.bearing[1] - S.bearing[0]) * hash(n + 0.3) + TURN) * DEG;
    // Even over the ground, not crowded towards the middle.
    const out = Math.sqrt(S.out[0] * S.out[0] + (S.out[1] * S.out[1] - S.out[0] * S.out[0]) * hash(n + 0.5));
    if (out + radius > S.out[1]) continue;
    const x = CX + out * Math.cos(bearing);
    const z = CZ - out * Math.sin(bearing);
    const y = S.height[0] + (S.height[1] - S.height[0]) * hash(n + 0.7);
    if (ROCKS.some((rock) => Math.hypot(x - rock.x, y - rock.top, z - rock.z) < S.crown)) continue;
    if (exhibits.some(([ex, ez]) => Math.hypot(x - ex, z - ez) < S.exhibit + radius)) continue;
    if (Math.hypot(x - DROP.x, z - DROP.z) < S.drop + radius) continue;
    if (strays.some((other) => Math.hypot(x - other.x, y - other.y, z - other.z) < S.apart)) continue;
    strays.push({ x, y, z, radius });
  }
  return strays;
}
