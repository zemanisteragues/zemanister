/**
 * Every number that shapes how the rover is built and how it drives, on every world alike.
 * Lengths are metres in the chassis frame: origin at the chassis centre, forward -Z, right +X, up +Y.
 *
 * What differs from world to world is not here but in that world's data: its gravity and its
 * `feel` (contract/feel.ts: hop height, tyre grip, steering and engine budgets, and the
 * optional top speeds, brakes, hill assist, thick air and air steering).
 */
import { CONFIG } from '../config';

/**
 * Magnitude of the moon's gravity, m/s². The suspension geometry below is laid out for it;
 * on another world the springs are re-rated instead (see `suspensionFor`).
 */
export const GRAVITY = Math.abs(CONFIG.physics.gravity);

/** Wheel order used everywhere: front-left, front-right, rear-left, rear-right. */
export const WHEEL_COUNT = 4;

export const TUNING = {
  mass: 260,
  /** Height of the chassis origin above the ground when resting on the suspension. */
  rideHeight: 0.86,
  /** Centre of mass, kept near axle height so hard braking and cornering cannot tip the rover. */
  centerOfMass: { x: 0, y: -0.42, z: 0.02 },
  /** Principal inertia about the chassis X (pitch), Y (yaw) and Z (roll) axes, kg·m². */
  inertia: { x: 230, y: 210, z: 150 },

  wheel: {
    radius: 0.45,
    width: 0.36,
    /** Lateral distance from the centre line to a wheel centre. */
    halfTrack: 0.76,
    /** Longitudinal distance from the chassis centre to an axle. */
    halfBase: 0.86,
  },

  suspension: {
    restLength: 0.42,
    /** Spring rate per unit of chassis mass, 1/s². Soft: the rover should float a little. */
    stiffness: 17,
    compression: 2.6,
    relaxation: 3.4,
    /** How far a wheel may travel either side of its rest length. */
    travel: 0.3,
    /** Force cap per wheel, as a multiple of the rover's weight. */
    maxForceWeights: 2.6,
  },

  grip: {
    /** Side stiffness of a tyre, and of the rear tyres while the handbrake is held. (The traction budgets are the world's: `WorldFeel.slip`, `handbrakeSlip`.) */
    side: 1,
    handbrakeSide: 0.7,
    /** What `RoverApi.setGrip` may scale the two budgets by. */
    scaleMin: 0.2,
    scaleMax: 3,
  },

  drive: {
    /** Top speed, and on boost, where a world's feel names none. (The engine's push is the world's: `WorldFeel.accel`, `boostAccel`.) */
    topSpeed: 14,
    boostSpeed: 22,
    reverseSpeed: 6.5,
    reverseAccel: 5.5,
    /** Speed band below the top speed over which the engine force fades out. */
    fade: 3.2,
    /** Deceleration of the service brakes, where a world's feel names none. */
    brake: 9.5,
    /** Engine braking with the throttle released. */
    coast: 2.4,
    /** Holding force once (nearly) stopped, so the rover does not creep down slopes. */
    park: 6,
    handbrake: 4,
    /** Rate at which speed above the current top speed is shed, 1/s. */
    overspeed: 1.6,
    /** Contact normal Y below which a tyre starts to lose drive, and where it has none (rim walls). */
    slopeFull: 0.8,
    slopeNone: 0.52,
    /** Steepest climb the hill assist reckons with, as the sine of the nose's pitch (see `WorldFeel.hillAssist`). */
    assistPitch: 0.6,
  },

  steer: {
    /** Lock at walking pace, radians. At speed it shrinks to what the world's `WorldFeel.lateralAccel` allows. */
    max: 0.56,
    /** Extra lock allowed while the handbrake is held, to throw the tail out. */
    handbrakeBoost: 1.5,
    /** Yaw rate (rad/s) above which a counter-torque reins the spin in, and how hard (1/s). */
    maxYawRate: 2.1,
    yawDamping: 9,
    /** How firmly the yaw rate is pulled towards what the steering asks for, off the handbrake (1/s). */
    yawAssist: 3,
    /** How fast the wheels turn towards the input / back to centre, rad/s. */
    rate: 2.3,
    returnRate: 3.6,
  },

  boost: {
    /** Seconds of boost in a full reserve. */
    duration: 3.6,
    /** Seconds to refill an empty reserve. */
    regen: 7.5,
    regenDelay: 0.9,
    /** Reserve needed before boost can re-engage. */
    minStart: 0.12,
  },

  hop: {
    // (How high a hop goes is the world's: `WorldFeel.hopApex`.)
    cooldown: 0.55,
    /** A hop pressed this long before touching down still fires. */
    buffer: 0.14,
    /** ... and one pressed this long after leaving the ground. */
    coyote: 0.1,
  },

  /** In the air, on a world whose `feel` lets the rover be steered there (`airSteer` 0 … 1 scales all three). */
  air: {
    /** Yaw rate at full lock and full `airSteer`, rad/s, and how firmly it is held to it, 1/s. */
    yawRate: 1.6,
    yawResponse: 4,
    /** How quickly the path comes round to where the nose points: sideways speed is shed at this rate, 1/s. */
    keel: 2.5,
  },

  /**
   * Weightless (`RoverApi.setWeightless`): no gravity, no wheels, the thrusters alone. The
   * first six are the defaults of a `WeightlessSpec`, which whoever sets the mode may change;
   * the rest are the rover's own.
   */
  weightless: {
    /** Speed along the nose at full throttle and astern at full reverse, m/s. Slow: it is a place to look round in. */
    speed: 8,
    reverse: 5,
    /** Speed up (hop held) and down (boost held), m/s. */
    climb: 6,
    /** Yaw rate at full steer, rad/s. */
    turn: 1.4,
    /** How quickly the velocity comes to what is asked, 1/s: let go at full speed, it drifts 5 m. */
    response: 1.6,
    /** Spin (WeightlessSpec.spin), rad/s² at full steer. 0: the steering sets the yaw rate. Above 0 it changes the rate, and the rate is kept. */
    spin: 0,
    /** How firmly the yaw rate is held to what the steering asks, 1/s: the nose stops turning almost as the stick is let go. */
    yawResponse: 6,
    /** The brake, or a hold, brings it to rest this many times as fast as letting go does. */
    stop: 3,
    /**
     * Sinking onto a floor. The wheels are only drawn there, and they hang a good third of a
     * metre under the hull: left to the hull, a rover that sank onto something would lie on
     * its belly with its tyres in it. So over anything solid the thrusters stop the descent
     * this far above the height it rides at on its wheels, metres (the tyres hang a little
     * lower with no weight on them), as if it had settled on them. They see the floor from
     * `settleFrom` metres above that and allow a sink rate of `settleRate` (1/s)
     * times what is left, which from that height is the full sink speed and at the floor
     * nothing; and while that rule is what holds the rover, the vertical thrust answers at
     * `settleResponse` (1/s), or it would arrive late.
     */
    clear: 0.05,
    settleFrom: 1.5,
    settleRate: 4,
    settleResponse: 12,
  },

  /** Winds and pulls (see `RoverApi.addPush`). */
  push: {
    /** Cap on the sum of all pushes, m/s². */
    max: 40,
    /**
     * A push with a lever swings the nose like a weathervane. In the air nothing else damps
     * that swing, so it is damped here, as a share of critical.
     */
    vaneDamping: 0.7,
    /** `RoverPush.steer`: the turn is reckoned as at no less than this speed, m/s; the wheels are turned at most this far by it, radians; and it comes on between these two speeds, so a rover at rest is not steered. */
    steerFloor: 3.5,
    steerMax: 0.16,
    steerFrom: 0.6,
    steerFull: 1.6,
    /** `RoverPush.whip`: the furthest the whip hangs to a push, radians. */
    whipMax: 0.8,
  },

  /** Where the rover last stood safely (worlds whose `recall` is 'last-safe'). */
  safe: {
    /** Seconds between two looks, and how many spots are remembered. */
    every: 0.25,
    slots: 16,
    /** The spot it is put back on is this many seconds older than its last moment on the ground: room to try again. */
    back: 1.5,
    /** There is ground this far round a safe spot, metres, and no step in it taller than `step`. */
    clear: 2.2,
    step: 1.1,
    /** The wheels stand on the ground itself: its height and theirs agree to this. */
    onGround: 0.45,
    /** All four wheels down and the roof this near to straight up. */
    upright: 0.94,
    /** Not while rising or falling faster than this, m/s. */
    maxClimb: 2,
    /** Nothing solid may stand over the spot within this height when the rover is put back. */
    headroom: 3.5,
  },

  attitude: {
    /** Spring / damper (per unit inertia) pulling the roof skywards while airborne. */
    airSpring: 7,
    airDamping: 2.6,
    /** Stronger hold when wheels touch but the rover is close to going over. */
    tipSpring: 16,
    tipDamping: 4,
    /** Chassis-up Y below which the tip assist engages. */
    tipFrom: 0.8,
    /** Pitch/roll rate (rad/s) above which the excess is damped away, and how hard (1/s). */
    maxTumble: 2.2,
    tumbleDamping: 12,
  },

  recover: {
    /** Chassis-up Y below which the rover counts as on its side or roof. */
    tiltedUp: 0.45,
    stillSpeed: 1.2,
    stillSpin: 1.4,
    /** Seconds spent tilted and still before it rights itself. */
    delay: 1.5,
    /** Duration of the righting move. */
    duration: 0.55,
    lift: 0.4,
    /** Up Y above which `reset` respawns instead of righting in place. */
    uprightUp: 0.72,
  },

  limits: {
    /**
     * Seconds the rover may spend beyond the drivable radius before it is recalled. The rim wall
     * stops it some 10 m short of the recall radius, so distance alone would leave it parked
     * against the rock with a weak signal for ever; the signal fades with time out there as well.
     * (Not on a world that ends in its own curve: nothing fades there and no time is counted.
     * Its rover is carried round, and the distances of that are not tuning of the rover's but
     * part of what the ground, the picture and the carry agree on: EDGE in src/contract/edge.ts.)
     */
    dwell: 6,
    /** The chassis centre this far under the ground, for this many seconds, and the rover is recalled too. */
    buried: 0.1,
    buriedDwell: 1,
    /**
     * On a world of decks, a chassis centre more than this far under a deck's underside is not
     * wedged in the slab but falling past it: that is a fall, and it is not cut short here.
     */
    buriedBelow: 2.5,
    /**
     * Hung up for this many seconds, the rover is put back as its world recalls it (on a
     * world of decks, where it last stood). It could not have driven off. Hung up means no
     * wheel on anything and moving slower than `strandedSpeed` (m/s, and rad/s of spin), on
     * any world; or, on a world of decks, not all four wheels
     * on the ground, part of the rover (within `edgeReach` metres of its centre) over the
     * void, the chassis more than `sunk` metres below its ride height over the deck beside
     * it (its belly is on the edge) and moving slower than `hungSpeed`.
     */
    stranded: 2.5,
    strandedSpeed: 0.4,
    /**
     * On open ground the first of those rules asks for this much downward pull (m/s²) left
     * over once every push is counted: with less, a rover in the air could keep that still
     * without lying on anything.
     */
    strandedDrop: 1,
    /**
     * On a world of decks, a third way of being hung up: not all four wheels on the ground,
     * part of the rover over the void, slower than `strandedSpeed`, for `stranded` seconds
     * of being asked to drive with more than `wedgedAsk` of the throttle, of which at least
     * `wedgedEach` seconds ahead and as many back (a rover that can still reverse out stays),
     * all within `wedgedRoom` metres of where that began.
     */
    wedgedAsk: 0.5,
    wedgedEach: 0.8,
    wedgedRoom: 1,
    hungSpeed: 1,
    edgeReach: 1.3,
    sunk: 0.4,
  },

  /** Afloat. Depths are measured from the still surface down to the tyre bottoms of a level rover. */
  swim: {
    /** Height of the chassis origin above the water when floating at rest: the lower third of the hull is under. */
    floatHeight: 0.14,
    /** Lift grows with depth to this power (wheels first, then the hull) and is capped at this many weights. */
    liftCurve: 1.5,
    maxLift: 3,
    /** Depth at which the belly gets wet: below it only the wheels wade, above it the hull drags, paddles and steers. */
    hullFrom: 0.34,
    /** Depth at which the rover counts as swimming, and the shallower one at which it stops. */
    afloatOn: 0.6,
    afloatOff: 0.45,
    /** Seconds out of the water (a leap) before a swimming rover stops counting as afloat. */
    afloatGrace: 1.6,

    topSpeed: 5,
    boostSpeed: 7.5,
    reverseSpeed: 2.8,
    accel: 7.5,
    boostAccel: 10,
    /** How hard the paddles chase the speed asked for, 1/s. */
    response: 4,

    /** Hull drag along the heading: linear (1/s) plus a term that grows with speed (1/m), for hard entries. */
    drag: 0.7,
    dragSquare: 0.025,
    /** Sideways drag, 1/s: the keel. High enough to carve a turn, low enough to slide a little. */
    sideDrag: 5.5,
    /** Wheels alone in the water (wading), 1/s. */
    wadeDrag: 0.3,
    /** Extra drag with the handbrake held, and while the rover is held for a countdown, 1/s. */
    brakeDrag: 3.2,
    heldDrag: 2.6,
    /** Vertical drag (1/s) and its speed-squared part (1/m), which takes the sting out of a dive. */
    heaveDrag: 4.3,
    slamDrag: 0.12,

    /** Yaw rate at full rudder, rad/s: turning on the spot, and at `turnPace` m/s or more. */
    turnRest: 1.05,
    turnCruise: 1.5,
    turnPace: 3,
    /** How firmly the yaw rate is pulled to what the rudder asks for, 1/s. */
    yawResponse: 6,

    /** Spring / damper (per unit inertia) that keeps the deck up; a capsized hull rolls back by itself. */
    rightSpring: 13,
    rightDamping: 5.5,
    /** How much the hull tilts with the slope of the swell under it (1 = lies on the surface). */
    rock: 2.2,
    /** Bow lift per m/s of speed, radians. */
    trim: 0.012,

    /**
     * Slipping past something slim the bow is pressed against. It applies below `slipBelow` m/s
     * with the belly this far in the water, to contacts narrower than `slipWidest` metres across
     * the bow; the hull is pushed sideways at `slipAccel` m/s² and its bow swung at `slipYaw`
     * rad/s (held to that at `slipGrip` 1/s, far harder than the rudder's own `yawResponse`), and
     * a side once chosen is kept for `slipKeep` seconds after the last touch.
     */
    slipFrom: 0.25,
    slipBelow: 1,
    slipWidest: 0.9,
    slipAccel: 6,
    slipYaw: 0.35,
    slipGrip: 30,
    slipKeep: 0.4,

    /** How far the hull is in the water (0 … 1) when the flames start to go out, and when they are out. */
    awashFrom: 0.3,
    awashFull: 0.6,

    /** The hop, afloat: a short dolphin leap. */
    leapApex: 1.15,
    leapCooldown: 0.9,
    /** Nose-up kick at the start of a leap, rad/s; the righting spring then tips the bow back in. */
    leapPitch: 1.1,
    /** Share of the forward speed that counts towards the size of a splash, and the speed of a full one. */
    splashForward: 0.4,
    splashFull: 9,
  },

  /** The collision hull, besides the belt round the wheels (see `hullPoints` in rover.ts). */
  hull: {
    /** Underside of the belly above the wheel bottoms of a resting rover. */
    belly: 0.36,
    /** The belt stops this far short of the tyres' outer faces, so the hull never sticks out past what is drawn. */
    inset: 0.01,
    /** The box over the deck: half extents and centre in the chassis frame. */
    deck: { halfX: 0.5, halfY: 0.21, halfZ: 0.66, y: 0.49, z: 0.18 },
  },
} as const;

export interface WheelDef {
  /** Chassis-space X of the wheel centre. */
  x: number;
  /** Chassis-space Z of the axle. */
  z: number;
  /** +1 for the right side, -1 for the left. */
  side: 1 | -1;
  front: boolean;
}

const { halfTrack, halfBase } = TUNING.wheel;

export const WHEELS: readonly WheelDef[] = [
  { x: -halfTrack, z: -halfBase, side: -1, front: true },
  { x: halfTrack, z: -halfBase, side: 1, front: true },
  { x: -halfTrack, z: halfBase, side: -1, front: false },
  { x: halfTrack, z: halfBase, side: 1, front: false },
];

/** How far the springs sag under the rover's own weight (on every world: see `suspensionFor`). */
export const SUSPENSION_SAG = GRAVITY / (WHEEL_COUNT * TUNING.suspension.stiffness);

/** Chassis-space Y of a wheel centre with the rover at rest. */
export const WHEEL_REST_Y = TUNING.wheel.radius - TUNING.rideHeight;

/** Chassis-space Y of the suspension hard points, placed so the resting ride height comes out as designed. */
export const SUSPENSION_TOP_Y = WHEEL_REST_Y + TUNING.suspension.restLength - SUSPENSION_SAG;

/** Half the width and length of the hull's belt: the wheel envelope, a hair inside the tyres. */
export const HULL_HALF_WIDTH = halfTrack + TUNING.wheel.width / 2 - TUNING.hull.inset;
export const HULL_HALF_LENGTH = halfBase + TUNING.wheel.radius - TUNING.hull.inset;

/** The box the hull sweeps (see `RoverApi.footprint`): belt to belt, belly to the top of the deck box. */
export const FOOTPRINT = {
  halfWidth: HULL_HALF_WIDTH,
  halfLength: HULL_HALF_LENGTH,
  bottom: TUNING.hull.belly,
  top: TUNING.rideHeight + TUNING.hull.deck.y + TUNING.hull.deck.halfY,
} as const;

export interface SuspensionRates {
  stiffness: number;
  compression: number;
  relaxation: number;
  /** Force cap per wheel, newtons. */
  maxForce: number;
}

/**
 * Spring and damper rates for a world with this much gravity (m/s², magnitude). The springs
 * stiffen in proportion, so the rover sags exactly as far as on the moon and rides at the same
 * height; the dampers go with the square root, which keeps the way it settles. On the moon
 * this returns the TUNING values themselves.
 */
export function suspensionFor(gravity: number): SuspensionRates {
  const weight = gravity / GRAVITY;
  const damping = Math.sqrt(weight);
  return {
    stiffness: TUNING.suspension.stiffness * weight,
    compression: TUNING.suspension.compression * damping,
    relaxation: TUNING.suspension.relaxation * damping,
    maxForce: TUNING.mass * gravity * TUNING.suspension.maxForceWeights,
  };
}
