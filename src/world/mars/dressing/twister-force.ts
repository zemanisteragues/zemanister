/**
 * What a dust devil does: it tugs the rover towards itself and round, takes it off its wheels
 * at the core, carries it up and round the funnel, and throws it clear. Loose things near its
 * foot go the same way.
 *
 * The rover is in one of three states:
 *
 *   free     Inside a devil's reach it is pulled in and along the wind, turned towards it and
 *            made light on its wheels, gently at the edge and harder than its tyres can hold
 *            further in. In the inner part the wind has it: whatever speed the rover has of its
 *            own is traded for the wind's, in towards the funnel and round it, so a rover that
 *            gets that deep is not slung out the other side, it goes in. Inside the core it is
 *            taken.
 *   held     Carried on a spiral round the funnel, rising, spun about its own axis and thrown
 *            about (its roof leans, and the lean goes round). Its velocity is steered to that
 *            path every step, so nothing it does or hits can keep it there past the ride: when
 *            the time is up it is let go as soon as its path points at open ground, and a fifth
 *            of the ride later at the latest. It is level again before that.
 *   thrown   Flung along the wind on a lob aimed at ground that is nobody else's, well inside
 *            the rim, and out of the way of every devil for the next few seconds. The devil's
 *            wind still has it a little: it is slowed before it comes down, kept nose-first and
 *            roof-up, and not allowed to fall faster than a hard landing. The wheels touching
 *            down ends it, and starts a short spell in which no devil can touch the rover.
 *
 * It never acts on a rover that is held or stowed, during a cinematic, during the countdown of
 * a run, or on ground that is a place's own (the fence). While a run is on, it does not tug:
 * only driving into a core is answered. A teleport, a recall, a change of world or the start of
 * a run lets go at once.
 *
 * A rover that is carried round the world (src/contract/edge.ts, 'rover:shift') while THROWN
 * flies on: a throw is a line, a pace and a clock, none of them a place, and the ground it is
 * measured against is asked for afresh every step. Letting go there would leave it to tumble
 * and to land as hard as it falls. A rover carried while HELD is let go: its place on the
 * spiral is half a world behind it. (No devil stands near enough to the rim for that; a throw
 * that found no open ground can reach it.)
 *
 * `step` must run once per fixed physics step.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import { WORLDS } from '../../../config';
import type { GameContext, RoverApi } from '../../../types';
import type { Fence } from './fence';
import { funnelAxis, funnelRadius, wanderAt, type Twister } from './twister';

/**
 * Pull towards the axis and along the wind at the edge of the core, m/s². Both grow with the
 * depth into the reach to the power 1.5: little at the edge, most of it in the inner half.
 */
const PULL_IN = 24;
const PULL_ROUND = 11;
/**
 * The rover is made light on its wheels: this share of its weight is taken at the edge of the
 * core, in proportion to the depth. Tyres that carry less hold less, and that is what lets the
 * pull win: from a little more than half way in the rover slides towards the funnel whatever
 * its wheels do; further out its tyres still hold, and steering away gets it clear.
 */
const LIGHTEN = 0.85;
/** How hard the nose is swung into the wind there, rad/s². */
const SWING = 5.5;
/** The tug fades in over this many metres outside ground that is a place's own. */
const FENCE_FADE = 5;
/**
 * From HOLD_FROM of the way in the wind begins to have the rover, and from HOLD_FULL it has it
 * wholly: what the rover does of its own is taken from it at HOLD_RATE (1/s) and replaced by
 * the wind's own motion, WIND_IN m/s towards the funnel (as the devil sees it: it closes on a
 * devil that is moving away) and WIND_ROUND m/s round it (over the ground), by at most
 * HOLD_MOST m/s². Without this a rover that misses the core by a metre keeps its speed and is
 * slung out the far side at 13 m/s and more, wherever that points; with it, what comes this
 * deep goes in. The step from "tugged" to "had" is kept short on purpose: in between, a rover
 * under power is swung a quarter turn round the devil and let go, pointing anywhere.
 */
const HOLD_FROM = 0.4;
const HOLD_FULL = 0.62;
const HOLD_RATE = 4.5;
const HOLD_MOST = 34;
const WIND_IN = 8;
const WIND_ROUND = 6;
/**
 * The wind's push along itself is for a rover going slower than the wind: it fades out between
 * ROUND_CAP - 3 and ROUND_CAP m/s of speed that way. However long it has a rover, the wind never
 * sends it off faster than that.
 */
const ROUND_CAP = 10;
/**
 * And it is lifted: on top of LIGHTEN, this share of its weight more is taken at the edge of the
 * core where the wind has it wholly (in proportion to the depth), up to LIFT_MOST of its weight
 * in all. From about three quarters of the way in that is more than the rover weighs: its
 * wheels leave the ground, no tyre holds it, and it flies the last metres in. (A rover standing
 * still is otherwise held by its tyres against any pull from the side.)
 */
const LIFT_MORE = 0.45;
const LIFT_MOST = 1.2;
/**
 * The wind never blows the rover towards ground that is a place's own (the canyon is 15 m
 * inside its fence): its push along itself fades out where the ground GUARD_LOOK metres
 * downwind is within GUARD_ROOM metres of a fence. The pull towards the funnel is not touched:
 * the funnel never stands on such ground.
 */
const GUARD_LOOK = 16;
const GUARD_ROOM = 12;
/**
 * A rover standing still holds itself like static friction would: each step it cancels what
 * little speed it has (vehicle/rover.ts, "parked on a slope"), and with it any push smaller
 * than that. Once the pull is more than BREAK_AWAY times the weight still on its wheels, a
 * rover slower than BREAK_PACE (m/s) is set moving at that pace along the pull instead: its
 * brakes and tyres then resist as they should, and it is dragged. That is from about a third
 * of the way in: a rover left standing there is reeled in, slowly at first, and taken. (At
 * 1.5 it began half way in, and a rover parked 13 m from a small devil never stirred.)
 */
const BREAK_AWAY = 0.6;
const BREAK_PACE = 0.9;

/** The rover rides this far outside the funnel's skin, and is drawn to its place on the spiral this firmly (1/s). */
const RIDE_CLEAR = 2.1;
const RIDE_GRIP = 5;
/** Most the carry may change the rover's velocity by, m/s²: gentle for the first moment, then nothing resists it. */
const CARRY_SOFT = 45;
const CARRY_HARD = 210;
/** How much faster than it goes round the funnel the rover is spun about its own axis while carried, rad/s. */
const TUMBLE = 2.2;
/**
 * Thrown about while carried: its roof leans LEAN radians off the vertical, and the way it leans
 * goes round at LEAN_TURN rad/s. The lean comes on over the first LEAN_IN seconds and is gone
 * again between LEAN_OUT[0] and LEAN_OUT[1] of the ride, so the rover is level when it is let go.
 * Held to that by a spring and a damper (per unit of inertia), stiff enough to win against the
 * rover's own wish to fly roof-up.
 */
const LEAN = 0.6;
const LEAN_TURN = 3.2;
const LEAN_IN = 0.6;
const LEAN_OUT = [0.5, 0.8] as const;
const LEAN_SPRING = 42;
const LEAN_DAMP = 7;
/** The camera is rattled this hard, this often (seconds), for as long as the rover is carried. */
const RIDE_RUMBLE = 0.2;
const RIDE_RUMBLE_EVERY = 0.3;

/** The rover's centre stands this high above the ground under its wheels. */
const RIDE_HEIGHT = 0.86;
/** Up-speed of the lob, the fastest the rover may fall, and the pace it lands at, m/s. */
const LOB = 6.5;
const FALL_CAP = 10.5;
const LAND_PACE = 7.5;
/** Share of the flight flown at full pace before the wind lets it slow. */
const GLIDE = 0.6;
/** How far the rover may roll on after it lands, checked for open ground. */
const ROLL_OUT = 14;
/**
 * The plain is strewn with boulders. Where the rover is to come down, and along its roll, the
 * ground is felt with rays this far apart (metres along the line, and to either side of it):
 * anything standing more than OBSTACLE above the ground there spoils that way out.
 */
const FEEL_STEP = 2;
const FEEL_SIDE = 0.9;
const OBSTACLE = 0.4;
/** Below this height above the ground a falling rover is slowed towards its landing pace, whatever the plan says. */
const FLARE = 4;
/** Clear of ground that is a place's own where it comes down, and along its roll; clear of the rim; clear of a find. */
const LAND_CLEAR = 6;
const ROLL_CLEAR = 2;
const RIM_CLEAR = 15;
const SPOT_CLEAR = 9;
/** And this far beyond the painted edge of any road, where it comes down and along its roll: lamps and signs stand on the verges. */
const ROAD_CLEAR = 4;
/**
 * And clear of the devils: where the rover comes down, and half its roll further on, no devil's
 * reach comes within DEVIL_CLEAR metres for the next AHEAD seconds (looked at every AHEAD_STEP).
 * The rover is not picked up again the moment it lands, nor dragged off while it stands there.
 * If no way out has that (a devil's patch is small), the best there is is taken and the rover
 * is left alone for COOLDOWN_NEAR seconds instead of COOLDOWN.
 */
const DEVIL_CLEAR = 4;
const AHEAD = 10;
const AHEAD_STEP = 0.5;
const AHEAD_COUNT = Math.round(AHEAD / AHEAD_STEP) + 1;
/** The throw may leave the wind's line by these angles (degrees), nearest first. */
const VEER = [0, 20, -20, 40, -40] as const;
const VEER_COS = VEER.map((degrees) => Math.cos((degrees * Math.PI) / 180));
const VEER_SIN = VEER.map((degrees) => Math.sin((degrees * Math.PI) / 180));
/** With no open ground that way, the ride goes on for at most this share of its length before the rover is let go regardless. */
const OVERTIME = 0.2;
/** Seconds after a ride in which no devil touches the rover. */
const COOLDOWN = 3.5;
const COOLDOWN_NEAR = 6.5;
/** A throw that has not touched down this long after it should have is over anyway. */
const THROWN_GRACE = 0.6;

/** Loose things: looked for this often (fixed steps), inside this many core radii, no heavier than this. */
const SWEEP_EVERY = 6;
const SWEEP_REACH = 1.7;
const SWEEP_MASS = 700;
/** Most loose bodies one devil carries at a time. */
const SWEEP_MOST = 24;
/** Devils further than this from the rover sweep nothing: nobody would see it. */
const SWEEP_RANGE = 120;

const NOTICE = 'Caught by a dust devil';

export type TwisterMode = 'free' | 'held' | 'thrown';

/** The last ride, for checks: where and how high, how long, where it came down. */
export interface TwisterRide {
  twister: number;
  /** Seconds carried, then seconds in the air after being let go. */
  held: number;
  thrown: number;
  /** Highest the rover's centre rose above the ground under the funnel. */
  height: number;
  /** Where it was taken, let go, and where it touched down. */
  from: { x: number; z: number };
  release: { x: number; z: number };
  landing: { x: number; z: number };
  /** Open ground along the throw when it was chosen, metres (negative: none was to be had). */
  clearance: number;
  /** True once the wheels are down again (or the ride was cut short: see `cut`). */
  done: boolean;
  /** Why it ended early, if it did: 'teleport', 'respawn', 'shift', 'activity', 'world', 'cinematic', 'flight', 'held', 'stowed'. */
  cut: string;
}

export interface TwisterForce {
  step(dt: number): void;
  /** Let go of the rover at once and leave it alone for a moment. */
  drop(why: string): void;
  readonly mode: TwisterMode;
  /** The devil that has the rover, or -1. */
  readonly holder: number;
  readonly cooldown: number;
  /** How hard the rover is being tugged right now, 0 … 1 (1 at a core's edge), and by which devil. */
  readonly tug: number;
  readonly tugBy: number;
  /** Rides so far, and the last one. */
  readonly rides: number;
  readonly last: Readonly<TwisterRide>;
  /** Loose bodies swept along at the last look. */
  readonly swept: number;
  dispose(): void;
}

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
const smooth = (value: number): number => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};
const wrap = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));

export function createTwisterForce(
  ctx: GameContext,
  twisters: readonly Twister[],
  fence: Fence,
  avoid: readonly { x: number; z: number }[],
  /** Metres beyond the painted edge of the nearest road (negative on one); may be capped a few tens of metres out. */
  roadGap: (x: number, z: number) => number,
): TwisterForce {
  const world = WORLDS.mars;
  const [cx, cz] = world.center;
  const rapier = ctx.rapier;
  const calm = ctx.reducedMotion;

  let mode: TwisterMode = 'free';
  let holder = -1;
  let clock = 0;
  let cooldown = 0;
  let tug = 0;
  let tugBy = -1;
  let rides = 0;
  let noticed = false;
  let rumble = 0;
  let swept = 0;
  let steps = 0;
  /** Inertia of the chassis about its vertical, and about its other two axes (their mean), read from the body the first time it is needed. */
  let inertia = 0;
  let inertiaTilt = 0;

  // The ride.
  let angle = 0;
  let startRadius = 0;
  let startHeight = 0;
  let targetX = 0;
  let targetY = 0;
  let targetZ = 0;
  let fresh = true;
  // The throw.
  let throwX = 0;
  let throwZ = 0;
  let throwPace = 0;
  let throwTime = 0;
  /** The throw could not be kept out of every devil's way: a longer spell of peace after it. */
  let crowded = false;

  const last: TwisterRide = {
    twister: -1,
    held: 0,
    thrown: 0,
    height: 0,
    from: { x: 0, z: 0 },
    release: { x: 0, z: 0 },
    landing: { x: 0, z: 0 },
    clearance: 0,
    done: true,
    cut: '',
  };

  const p = { x: 0, y: 0, z: 0 };
  const v = { x: 0, y: 0, z: 0 };
  const w = { x: 0, y: 0, z: 0 };
  const q = { x: 0, y: 0, z: 0, w: 1 };
  const push = { x: 0, y: 0, z: 0 };
  const twist = { x: 0, y: 0, z: 0 };
  const axis = { x: 0, z: 0 };
  const spot = { x: 0, z: 0 };

  /*
   * The only two places the rover is acted on. A planned `ctx.rover.addPush` can take over the
   * first one as it stands: (x, y, z) is an impulse in newton-seconds for this step.
   */
  const pushRover = (rover: RoverApi, x: number, y: number, z: number): void => {
    push.x = x;
    push.y = y;
    push.z = z;
    rover.body.applyImpulse(push, true);
  };
  /** Turn the rover: (x, y, z) is a torque impulse in the world's axes, `y` about the vertical. */
  const twistRover = (rover: RoverApi, x: number, y: number, z: number): void => {
    twist.x = x;
    twist.y = y;
    twist.z = z;
    rover.body.applyTorqueImpulse(twist, true);
  };
  /**
   * Lean the rover's roof `lean` radians off the vertical towards compass angle `towards` (0
   * leaves it roof-up), with a spring and a damper on its pitch and roll. Its spin about its
   * own vertical is left alone.
   */
  const leanRover = (rover: RoverApi, lean: number, towards: number, dt: number): void => {
    if (inertiaTilt <= 0) return;
    // Its roof, in the world's axes.
    const ux = 2 * (q.x * q.y - q.w * q.z);
    const uy = 1 - 2 * (q.x * q.x + q.z * q.z);
    const uz = 2 * (q.y * q.z + q.w * q.x);
    const sine = Math.sin(lean);
    const tx = sine * Math.cos(towards);
    const ty = Math.cos(lean);
    const tz = sine * Math.sin(towards);
    // What turns the roof towards where it should point, less its pitch and roll as they are.
    const along = w.x * ux + w.y * uy + w.z * uz;
    const k = LEAN_SPRING * inertiaTilt * dt;
    const d = LEAN_DAMP * inertiaTilt * dt;
    twistRover(
      rover,
      (uy * tz - uz * ty) * k - (w.x - along * ux) * d,
      (uz * tx - ux * tz) * k - (w.y - along * uy) * d,
      (ux * ty - uy * tx) * k - (w.z - along * uz) * d,
    );
  };

  const feeler = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  const solid = rapier.QueryFilterFlags.EXCLUDE_SENSORS;
  /** Something stands on the ground at (x, z): a boulder, a find, a piece of furniture. */
  const standsAt = (rover: RoverApi, x: number, z: number): boolean => {
    feeler.origin.x = x;
    feeler.origin.y = ctx.terrain.heightAt(x, z) + 10;
    feeler.origin.z = z;
    return ctx.physics.world.castRay(feeler, 10 - OBSTACLE, true, solid, undefined, undefined, rover.body) !== null;
  };

  /**
   * Metres of open ground round a throw from (x, z) along (dx, dz) that lands `reach` away and
   * rolls on: the least of its margins to the fence, the rim, the roads and the finds; and -1 if
   * something stands where it would come down or roll. Negative is no good.
   */
  const clearance = (rover: RoverApi, x: number, z: number, dx: number, dz: number, reach: number): number => {
    let least = Infinity;
    for (let i = 0; i <= 3; i++) {
      const far = reach + (ROLL_OUT * i) / 3;
      const lx = x + dx * far;
      const lz = z + dz * far;
      least = Math.min(least, fence.gap(lx, lz) - (i === 0 ? LAND_CLEAR : ROLL_CLEAR), world.radius - RIM_CLEAR - Math.hypot(lx - cx, lz - cz), roadGap(lx, lz) - ROAD_CLEAR);
      for (let s = 0; s < avoid.length; s++) least = Math.min(least, Math.hypot(lx - avoid[s].x, lz - avoid[s].z) - SPOT_CLEAR);
    }
    if (least < 0) return least;
    // The ground itself, from a little before the landing to the end of the roll, three abreast.
    for (let far = reach - 2 * FEEL_STEP; far <= reach + ROLL_OUT; far += FEEL_STEP) {
      for (let side = -1; side <= 1; side++) {
        if (standsAt(rover, x + dx * far - dz * side * FEEL_SIDE, z + dz * far + dx * side * FEEL_SIDE)) return -1;
      }
    }
    return least;
  };

  /** Where every devil will be over the next AHEAD seconds, AHEAD_STEP apart: (x, z) pairs, devil by devil. */
  const ahead = new Float32Array(Math.max(1, twisters.length) * AHEAD_COUNT * 2);
  const lookAhead = (): void => {
    let o = 0;
    for (let k = 0; k < twisters.length; k++) {
      const tw = twisters[k];
      for (let j = 0; j < AHEAD_COUNT; j++) {
        wanderAt(tw, tw.clock + j * AHEAD_STEP * tw.pace, spot);
        ahead[o++] = spot.x;
        ahead[o++] = spot.z;
      }
    }
  };
  /** Metres by which (x, z) stays clear of every devil's reach over that time (see `lookAhead`); negative inside one. */
  const devilRoom = (x: number, z: number): number => {
    let least = Infinity;
    let o = 0;
    for (let k = 0; k < twisters.length; k++) {
      const need = twisters[k].pull + DEVIL_CLEAR;
      for (let j = 0; j < AHEAD_COUNT; j++, o += 2) least = Math.min(least, Math.hypot(x - ahead[o], z - ahead[o + 1]) - need);
    }
    return least;
  };
  /**
   * How good a throw from (x, z) along (dx, dz) to `reach` metres away is: negative is no good.
   * Open ground comes first (see `clearance`); a way out with open ground but a devil coming
   * scores by how close the devil comes, and is only taken when there is nothing better.
   */
  const wayOut = (rover: RoverApi, x: number, z: number, dx: number, dz: number, reach: number): number => {
    const open = clearance(rover, x, z, dx, dz, reach);
    if (open < 0) return open - 1000;
    const far = reach + ROLL_OUT * 0.5;
    return Math.min(open, devilRoom(x + dx * reach, z + dz * reach), devilRoom(x + dx * far, z + dz * far));
  };

  const shake = (amount: number): void => {
    if (!calm) ctx.cameraRig?.shake(amount);
  };

  const release = (why: string): void => {
    if (mode !== 'free') {
      last.done = true;
      last.cut = why;
    }
    mode = 'free';
    holder = -1;
    tug = 0;
    tugBy = -1;
    cooldown = COOLDOWN;
  };

  const grab = (rover: RoverApi, k: number): void => {
    const tw = twisters[k];
    mode = 'held';
    holder = k;
    clock = 0;
    fresh = true;
    rumble = RIDE_RUMBLE_EVERY;
    // Heights of the ride are measured from the ground under the funnel's foot.
    startHeight = Math.max(0.5, p.y - tw.ground);
    funnelAxis(tw, startHeight, axis);
    const dx = p.x - (tw.px + axis.x);
    const dz = p.z - (tw.pz + axis.z);
    angle = Math.atan2(dz, dx);
    startRadius = Math.max(0.6, Math.hypot(dx, dz));
    rides++;
    last.twister = k;
    last.held = 0;
    last.thrown = 0;
    last.height = startHeight;
    last.from.x = p.x;
    last.from.z = p.z;
    last.clearance = 0;
    last.done = false;
    last.cut = '';
    if (!noticed) {
      noticed = true;
      ctx.events.emit('ui:notice', { text: NOTICE });
    }
    shake(tw.big ? 0.75 : 0.55);
    // A rush of air: the roar that runs down, and the whoosh of the boost pitched low.
    ctx.audio?.play('cutoff', { volume: tw.big ? 1 : 0.8, rate: tw.big ? 1.1 : 1.5, at: rover.position });
    ctx.audio?.play('boost', { volume: 0.8, rate: 0.7, at: rover.position });
  };

  /** Let go: set the rover on a lob along (dx, dz) that comes down `reach` metres away. */
  const fling = (rover: RoverApi, dx: number, dz: number, reach: number, mass: number, gravity: number): void => {
    const landing = ctx.terrain.heightAt(p.x + dx * reach, p.z + dz * reach);
    // Up to the top of the lob, then down to the ground, never faster than FALL_CAP.
    const drop = Math.max(0.5, p.y - landing - RIDE_HEIGHT + (LOB * LOB) / (2 * gravity));
    const braked = (FALL_CAP * FALL_CAP) / (2 * gravity);
    const down = drop <= braked ? Math.sqrt((2 * drop) / gravity) : FALL_CAP / gravity + (drop - braked) / FALL_CAP;
    throwTime = LOB / gravity + down;
    // Full pace for the first part of the flight, easing to the landing pace over the rest.
    const slowing = (1 - GLIDE) / 2;
    throwPace = clamp((reach / throwTime - LAND_PACE * slowing) / (GLIDE + slowing), LAND_PACE, 26);
    throwX = dx;
    throwZ = dz;
    pushRover(rover, (dx * throwPace - v.x) * mass, (LOB - v.y) * mass, (dz * throwPace - v.z) * mass);
    mode = 'thrown';
    last.held = clock;
    last.release.x = p.x;
    last.release.z = p.z;
    clock = 0;
    ctx.audio?.play('boost', { volume: 0.7, rate: 1, at: rover.position });
  };

  /* ---------------------------------------------------------------- the rover */

  const stepFree = (rover: RoverApi, dt: number, mass: number, gravity: number): void => {
    tug = 0;
    tugBy = -1;
    if (cooldown > 0) {
      cooldown -= dt;
      return;
    }
    // On a place's own ground nothing reaches the rover; just outside it, a little.
    const open = clamp(fence.gap(p.x, p.z) / FENCE_FADE, 0, 1);
    if (open <= 0) return;
    const running = ctx.activities.current !== null;
    for (let k = 0; k < twisters.length; k++) {
      const tw = twisters[k];
      const dx = tw.px - p.x;
      const dz = tw.pz - p.z;
      const distance = Math.hypot(dx, dz);
      // Out of reach, or flying over its head.
      if (distance >= tw.pull || p.y - tw.ground > tw.height * 0.7) continue;
      if (distance < (running ? tw.core * 0.8 : tw.core)) {
        grab(rover, k);
        return;
      }
      if (running) continue;
      const u = clamp((tw.pull - distance) / (tw.pull - tw.core), 0, 1) * open;
      if (u <= tug) continue;
      tug = u;
      tugBy = k;
      const nx = dx / Math.max(distance, 0.01);
      const nz = dz / Math.max(distance, 0.01);
      // The wind runs round the funnel: at right angles to the way in.
      const tx = nz * tw.dir;
      const tz = -nx * tw.dir;
      const depth = u ** 1.5;
      const inwards = PULL_IN * depth;
      // Never blown towards a place's own ground (see GUARD_LOOK).
      const guard = clamp(fence.gap(p.x + tx * GUARD_LOOK, p.z + tz * GUARD_LOOK) / GUARD_ROOM, 0, 1);
      const hold = smooth((u - HOLD_FROM) / (HOLD_FULL - HOLD_FROM));
      // How fast it already goes the wind's way, over the ground.
      const going = v.x * tx + v.z * tz;
      const round = PULL_ROUND * depth * (1 - hold) * guard * clamp((ROUND_CAP - going) / 3, 0, 1);
      const lighter = Math.min(LIFT_MOST, (LIGHTEN + LIFT_MORE * hold) * u);
      let fx = nx * inwards + tx * round;
      let fz = nz * inwards + tz * round;
      if (hold > 0) {
        // The wind has it: its own motion is traded for the wind's.
        // (A rover already diving in faster than the wind would take it is not slowed.)
        let more = Math.max(0, WIND_IN - ((v.x - tw.vx) * nx + (v.z - tw.vz) * nz)) * HOLD_RATE * hold;
        let along = (WIND_ROUND - going) * HOLD_RATE * hold;
        if (along > 0) along *= guard;
        const asked = Math.hypot(more, along);
        const most = HOLD_MOST * hold;
        if (asked > most) {
          more *= most / asked;
          along *= most / asked;
        }
        fx += nx * more + tx * along;
        fz += nz * more + tz * along;
      }
      const force = Math.hypot(fx, fz);
      let ix = fx * dt;
      let iz = fz * dt;
      if (force > BREAK_AWAY * gravity * Math.max(0, 1 - lighter) && Math.hypot(v.x, v.z) < BREAK_PACE) {
        // Standing still, or nearly: broken loose (see BREAK_AWAY).
        ix += (fx / force) * BREAK_PACE - v.x;
        iz += (fz / force) * BREAK_PACE - v.z;
      }
      pushRover(rover, ix * mass, gravity * lighter * mass * dt, iz * mass);
      // The nose is swung into the wind: this is what the steering has to fight.
      if (force > 0.01 && inertia > 0) {
        const fwd = rover.forward;
        const sine = (fwd.z * fx - fwd.x * fz) / force;
        twistRover(rover, 0, sine * SWING * depth * inertia * dt, 0);
      }
    }
    if (tug > 0.3) {
      rumble -= dt;
      if (rumble <= 0) {
        rumble = 0.28;
        shake(0.16 * tug * tug);
      }
    }
  };

  const stepHeld = (rover: RoverApi, dt: number, mass: number, gravity: number): void => {
    const tw = twisters[holder];
    clock += dt;
    const pace = calm ? 0.6 : 1;
    const s = Math.min(1, clock / tw.ride);
    // Up fast at first, then slower: most of the ride is spent high.
    const height = startHeight + (tw.lift - startHeight) * (1 - (1 - s) ** 2.4);
    // Round at full rate, easing a little towards the end so the throw is not a jolt.
    const rate = tw.rate * pace * (1 - 0.3 * smooth((s - 0.55) / 0.45));
    angle += tw.dir * rate * dt;
    funnelAxis(tw, height, axis);
    const radius = startRadius + (funnelRadius(tw, height) + RIDE_CLEAR - startRadius) * smooth(clock / 0.9);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const x = tw.px + axis.x + cos * radius;
    const y = tw.ground + height;
    const z = tw.pz + axis.z + sin * radius;
    // How fast its place on the spiral is moving (as it was a step ago), plus a pull towards it.
    let wx = fresh ? v.x : (x - targetX) / dt;
    let wy = fresh ? v.y : (y - targetY) / dt;
    let wz = fresh ? v.z : (z - targetZ) / dt;
    fresh = false;
    targetX = x;
    targetY = y;
    targetZ = z;
    let ex = x - p.x;
    let ey = y - p.y;
    let ez = z - p.z;
    const off = Math.hypot(ex, ey, ez);
    if (off > 3) {
      ex *= 3 / off;
      ey *= 3 / off;
      ez *= 3 / off;
    }
    wx += ex * RIDE_GRIP - v.x;
    wy += ey * RIDE_GRIP - v.y;
    wz += ez * RIDE_GRIP - v.z;
    const most = (CARRY_SOFT + (CARRY_HARD - CARRY_SOFT) * smooth(clock / 0.35)) * dt;
    const change = Math.hypot(wx, wy, wz);
    const scale = change > most ? most / change : 1;
    // (Gravity acts during the step that follows: held off here, or the rover would hang low.)
    pushRover(rover, wx * scale * mass, (wy * scale + gravity * dt) * mass, wz * scale * mass);
    // Turned about its own axis as it goes round.
    // (Going round from east to south is a turn to the right: negative about the vertical.)
    if (inertia > 0) twistRover(rover, 0, (-tw.dir * (rate + (calm ? 0 : TUMBLE)) - w.y) * Math.min(1, 6 * dt) * inertia, 0);
    // And thrown about: roof-up again well before it is let go.
    const lean = calm ? 0 : LEAN * smooth(clock / LEAN_IN) * (1 - smooth((s - LEAN_OUT[0]) / (LEAN_OUT[1] - LEAN_OUT[0])));
    leanRover(rover, lean, -tw.dir * LEAN_TURN * clock, dt);
    rumble -= dt;
    if (rumble <= 0) {
      rumble = RIDE_RUMBLE_EVERY;
      shake(RIDE_RUMBLE);
    }
    last.height = Math.max(last.height, p.y - tw.ground);
    last.held = clock;

    if (clock < tw.ride) return;
    // Time is up: off along the wind, or a little to either side of it, as soon as that leads
    // to open ground that no devil is about to cross.
    lookAhead();
    const dx = -sin * tw.dir;
    const dz = cos * tw.dir;
    let open = -Infinity;
    let bestX = dx;
    let bestZ = dz;
    let bestReach = tw.fling;
    for (let i = 0; i < VEER.length && open < 0; i++) {
      const vx = dx * VEER_COS[i] - dz * VEER_SIN[i];
      const vz = dz * VEER_COS[i] + dx * VEER_SIN[i];
      const score = wayOut(rover, p.x, p.z, vx, vz, tw.fling);
      if (score > open) {
        open = score;
        bestX = vx;
        bestZ = vz;
      }
    }
    if (open < 0) {
      // Not yet: carried on for a moment more. Then the best way out there is, shorter if it has to be.
      if (clock < tw.ride * (1 + OVERTIME)) return;
      for (let shorter = 0; shorter < 3 && open < 0; shorter++) {
        const reach = tw.fling * (1 - 0.28 * shorter);
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          const score = wayOut(rover, p.x, p.z, Math.cos(a), Math.sin(a), reach);
          if (score > open) {
            open = score;
            bestX = Math.cos(a);
            bestZ = Math.sin(a);
            bestReach = reach;
          }
        }
      }
    }
    last.clearance = open;
    crowded = open < 0;
    fling(rover, bestX, bestZ, bestReach, mass, gravity);
  };

  const stepThrown = (rover: RoverApi, dt: number, mass: number, gravity: number): void => {
    clock += dt;
    last.thrown = clock;
    const above = p.y - ctx.terrain.heightAt(p.x, p.z);
    last.height = Math.max(last.height, above);
    // Down on its wheels; or lying on something, or simply overdue: either way it is no longer flying.
    const down = clock > 0.25 && rover.grounded;
    const lying = clock > 0.5 && above < RIDE_HEIGHT + 0.75 && Math.abs(v.y) < 1.2;
    if (down || lying || clock > throwTime + THROWN_GRACE) {
      last.landing.x = p.x;
      last.landing.z = p.z;
      last.done = true;
      mode = 'free';
      holder = -1;
      cooldown = crowded ? COOLDOWN_NEAR : COOLDOWN;
      shake(0.45);
      return;
    }
    // Along its line at the planned pace, slowing over the last part of the flight.
    const part = clock / throwTime;
    let pace = part < GLIDE ? throwPace : throwPace + (LAND_PACE - throwPace) * Math.min(1, (part - GLIDE) / (1 - GLIDE));
    // Ground coming up sooner than planned (a crater's lip, a rise): slowed for it all the same.
    if (v.y < 0 && above < FLARE) pace = Math.min(pace, LAND_PACE + Math.max(0, above - RIDE_HEIGHT - 0.35) * 2.2);
    let wx = throwX * pace - v.x;
    let wz = throwZ * pace - v.z;
    const change = Math.hypot(wx, wz);
    const most = 16 * dt;
    if (change > most) {
      wx *= most / change;
      wz *= most / change;
    }
    // The dust under it: it may not fall faster than a hard landing.
    const lift = v.y < -FALL_CAP ? -FALL_CAP - v.y + gravity * dt : 0;
    pushRover(rover, wx * mass, lift * mass, wz * mass);
    // Nose along its travel and roof up, so it lands rolling.
    if (inertia > 0) {
      const wanted = clamp(wrap(Math.atan2(-throwX, -throwZ) - rover.heading) * 5, -5, 5);
      twistRover(rover, 0, (wanted - w.y) * Math.min(1, 8 * dt) * inertia, 0);
    }
    leanRover(rover, 0, 0, dt);
  };

  /* ------------------------------------------------------------- loose things */

  const shapes = twisters.map((tw) => new rapier.Cylinder(tw.lift * 0.5 + 2, tw.core * SWEEP_REACH));
  const upright = { x: 0, y: 0, z: 0, w: 1 };
  const centre = { x: 0, y: 0, z: 0 };
  const bp = { x: 0, y: 0, z: 0 };
  const bv = { x: 0, y: 0, z: 0 };
  const shove = { x: 0, y: 0, z: 0 };
  const loose = rapier.QueryFilterFlags.EXCLUDE_FIXED | rapier.QueryFilterFlags.EXCLUDE_KINEMATIC | rapier.QueryFilterFlags.EXCLUDE_SENSORS;
  /**
   * What the last look found. Bodies are only noted while the physics is being asked: it cannot
   * be changed from inside its own query, so the shoving comes after.
   */
  const found: (RAPIER.RigidBody | null)[] = new Array<RAPIER.RigidBody | null>(SWEEP_MOST).fill(null);
  let foundCount = 0;
  const note = (collider: RAPIER.Collider): boolean => {
    const body = collider.parent();
    if (!body || !body.isDynamic()) return true;
    // A thing of several colliders is one thing.
    for (let i = 0; i < foundCount; i++) if (found[i] === body) return true;
    found[foundCount++] = body;
    return foundCount < SWEEP_MOST;
  };

  /** Carry one loose body with the wind of `tw`: round, in to the funnel's skin, and up. `dt` is the time since it was last looked at. */
  const shoveOne = (tw: Twister, body: RAPIER.RigidBody, dt: number): void => {
    const mass = body.mass();
    if (!(mass > 0) || mass > SWEEP_MASS) return;
    body.translation(bp);
    // What stands on a place's own ground is that place's.
    if (fence.gap(bp.x, bp.z) <= 0) return;
    const h = bp.y - tw.ground;
    funnelAxis(tw, Math.max(0, h), axis);
    const dx = bp.x - (tw.px + axis.x);
    const dz = bp.z - (tw.pz + axis.z);
    const distance = Math.max(0.05, Math.hypot(dx, dz));
    const reach = tw.core * SWEEP_REACH;
    if (distance > reach) return;
    body.linvel(bv);
    const nx = dx / distance;
    const nz = dz / distance;
    // Past the top of the carry it is on its own, and leaves along the wind.
    const carried = h < tw.lift * 0.75;
    const skin = funnelRadius(tw, Math.max(0, h)) + 0.8;
    const round = Math.min(15, 5 + tw.rate * distance);
    const outwards = clamp((skin - distance) * 2.5, -5, 3);
    const wx = -nz * tw.dir * round + nx * outwards - bv.x;
    const wy = (carried ? 6.5 : -1) - bv.y;
    const wz = nx * tw.dir * round + nz * outwards - bv.z;
    // Stronger towards the middle; never more than a firm shove at a time.
    const grip = Math.min(1, 5 * dt) * (1 - 0.6 * (distance / reach));
    shove.x = wx * grip * mass;
    shove.y = (wy * grip + (carried ? Math.abs(ctx.physics.gravityAt(bp.x, bp.z)) * dt : 0)) * mass;
    shove.z = wz * grip * mass;
    body.applyImpulse(shove, true);
    swept++;
  };

  const sweep = (rover: RoverApi, dt: number): void => {
    // One devil a step, each in its turn: every one is looked at SWEEP_EVERY steps apart at the least.
    steps++;
    const every = Math.max(SWEEP_EVERY, twisters.length);
    const turn = steps % every;
    if (turn >= twisters.length) return;
    if (turn === 0) swept = 0;
    const tw = twisters[turn];
    if (Math.hypot(tw.px - rover.position.x, tw.pz - rover.position.z) > SWEEP_RANGE) return;
    centre.x = tw.px;
    centre.y = tw.ground + tw.lift * 0.5;
    centre.z = tw.pz;
    foundCount = 0;
    ctx.physics.world.intersectionsWithShape(centre, upright, shapes[turn], note, loose, undefined, undefined, rover.body);
    for (let i = 0; i < foundCount; i++) {
      shoveOne(tw, found[i] as RAPIER.RigidBody, dt * every);
      found[i] = null;
    }
  };

  /* ----------------------------------------------------------------- wiring */

  const offs = [
    ctx.events.on('rover:teleport', () => release('teleport')),
    ctx.events.on('rover:respawn', () => release('respawn')),
    // Carried round the world: a ride is over, a throw goes on as it was (see the header).
    ctx.events.on('rover:shift', () => {
      if (mode === 'held') release('shift');
    }),
    ctx.events.on('rover:travel', () => release('teleport')),
    ctx.events.on('world:change', () => release('world')),
    ctx.events.on('activity:start', () => release('activity')),
    ctx.events.on('activity:countdown', () => {
      if (mode !== 'free') release('activity');
    }),
    ctx.events.on('cine:begin', () => release('cinematic')),
  ];

  return {
    step(dt) {
      const rover = ctx.rover as RoverApi | undefined;
      if (!rover || twisters.length === 0) return;
      // Hands off: a cinematic, a rover that is on or in a ship or in a trip between worlds (the
      // devils act on the body directly, so the rover's shelter does not keep them off), one
      // that is put away or held, the countdown of a run (whether or not its place holds the
      // rover for it), another world.
      const barred = ctx.state.cinematic
        ? 'cinematic'
        : ctx.flight?.busy
          ? 'flight'
          : rover.stowed
            ? 'stowed'
            : rover.held
              ? 'held'
              : ctx.activities.current?.phase === 'countdown'
                ? 'activity'
                : ctx.worlds.current.id !== world.id
                  ? 'world'
                  : '';
      if (barred) {
        if (mode !== 'free') release(barred);
        tug = 0;
        tugBy = -1;
        return;
      }
      const body = rover.body;
      body.translation(p);
      body.linvel(v);
      body.angvel(w);
      body.rotation(q);
      const mass = body.mass();
      const gravity = Math.abs(ctx.physics.gravityAt(p.x, p.z));
      if (inertia === 0) {
        body.principalInertia(bv);
        inertia = bv.y;
        inertiaTilt = (bv.x + bv.z) / 2;
      }
      if (mode === 'held') stepHeld(rover, dt, mass, gravity);
      else if (mode === 'thrown') stepThrown(rover, dt, mass, gravity);
      else stepFree(rover, dt, mass, gravity);
      sweep(rover, dt);
    },
    drop: release,
    get mode() {
      return mode;
    },
    get holder() {
      return holder;
    },
    get cooldown() {
      return cooldown;
    },
    get tug() {
      return tug;
    },
    get tugBy() {
      return tugBy;
    },
    get rides() {
      return rides;
    },
    last,
    get swept() {
      return swept;
    },
    dispose() {
      for (const off of offs) off();
      mode = 'free';
      holder = -1;
    },
  };
}
