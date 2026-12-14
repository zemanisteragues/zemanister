/**
 * A band: the beings of one place (a settlement, a camp, one roamer's patch) and their day.
 *
 * THE DAY. A place gives spots where things are done (tending, mending, carrying, resting,
 * looking at the sky, a burrow to pop in and out of). Each being picks a free spot, walks to
 * it round whatever stands in the way, does what is done there for a while and picks another.
 * Now and then one walks over to a neighbour and the two face each other for a chat.
 *
 * THE ROVER. Within its people's `notice` distance a being turns to watch the rover and
 * greets it (or shrinks from it: the shy ones duck, into their burrow if they stand in one).
 * It is never run over and never in the way:
 *  1. it looks along the rover's path over the next second or so and, if that comes near,
 *     walks out of it sideways in good time, to ground that is free (`KeepOff`), and goes back
 *     to what it was doing once the rover has gone;
 *  2. whatever happens (a sudden turn, a teleport, a landing from a hop) it is never drawn
 *     inside the hull: each frame anything too close is put beside the hull, or lifted over it
 *     where there is no free ground beside. "Too close" counts everything drawn of it (its
 *     `girth`: claws, wings, a broom, what streams behind it when it hurries).
 * It has no collider: the rover cannot hit it and it cannot stop the rover.
 *
 * SHELTER. A place may send everyone somewhere safe for a while (`shelter`: Earth's
 * Holiday-makers, up the sand before the big wave). Each drops what it is doing, hurries to
 * the nearest free of the spots it is given, at the pace it steps out of the rover's way at,
 * and stands there facing where the spot says; the spots may lie outside the place's disc. The
 * two rules above hold all the while. Called with null, the day goes on: everyone picks a spot
 * and walks back to it. A band that was asleep meanwhile is found on its spots when it wakes.
 *
 * COST. A band whose place is further from the rover than its wake distance does nothing at
 * all. Awake, members far from the camera are stepped every second, fourth or eighth frame.
 * Nothing here allocates per frame.
 */
import * as THREE from 'three';
import { STREAM } from '../../../config';
import type { GameContext } from '../../../types';
import type { KeepOff } from '../keepoff';
import { ACT, blankPose, gaitSway, type Herd, type Pose } from './herd';
import type { Reaction } from './species';

export type SpotKind = 'idle' | 'tend' | 'mend' | 'carry' | 'rest' | 'gaze' | 'burrow';

/** Somewhere in a place where a being does something. */
export interface SpotDef {
  x: number;
  z: number;
  kind: SpotKind;
  /** The point it faces while there (the thing it tends, the door it came out of). Default: the place's centre. */
  faceAt?: readonly [number, number];
}

export interface BandOptions {
  /** Who lives here: how many of which herd. More than one entry mixes peoples (Earth's holiday-makers). */
  members: readonly { herd: Herd; count: number }[];
  keepOff: KeepOff;
  /** The disc they live on. They leave it only to step out of the rover's way, and come back. */
  center: readonly [number, number];
  radius: number;
  spots: readonly SpotDef[];
  seed: number;
  /** Metres beyond `radius` at which the whole band stops being stepped. Default STREAM.siteWake. */
  wake?: number;
  /** They stand where they are put and only turn, greet and step aside (statues that live: the Watchers). */
  rooted?: boolean;
  /** Everyone faces this point when idle (the hole, the sea). */
  faceAt?: readonly [number, number];
  /**
   * Metres beyond `radius` that its members may ever be sent (`Band.shelter` to spots outside
   * the disc): the herd keeps that much room for them, so none is culled out there. Default:
   * the 8 m they may step out of the rover's way by.
   */
  reach?: number;
}

/** What a test reads: where everyone is and how close the rover came. */
export interface BandCensus {
  x: number;
  z: number;
  /** Feet above the ground (a startled jump). */
  rise: number;
  radius: number;
  /** How far anything drawn of it reaches from (x, z). */
  girth: number;
  top: number;
  state: string;
  /** What it is doing at its spot (`ACT`), and which way it faces. */
  act: number;
  heading: number;
  hidden: boolean;
}

export interface BandStats {
  members: number;
  /** Stepped in the last update: 0 while the band sleeps. (Where its site sleeps, `update` is not called and this keeps its last value.) */
  stepped: number;
  /** Stepping out of the rover's way right now. */
  dodging: number;
  /** Times a being had to be put beside the hull (rule 2), since the band was made. */
  pushes: number;
  /** Times a being jumped or was lifted over the hull for want of free ground beside it. */
  lifts: number;
}

export interface Band {
  readonly stats: Readonly<BandStats>;
  update(dt: number, elapsed: number): void;
  /** Everyone's place, for tests. Allocates: not for per-frame use. */
  census(): BandCensus[];
  /**
   * Send everyone to shelter: each leaves what it is doing and hurries to the nearest free of
   * `spots` (which may lie outside the place's disc: see `BandOptions.reach`), at the pace it
   * steps out of the rover's way at, and stands there facing where the spot says. With more
   * members than spots, the rest stand a pace off the nearest. They still step out of the
   * rover's way and go back to their spot. null (or no spots): the day goes on. The list is
   * kept and read until then. A band that is asleep, or whose site is, does not move: it is
   * put on its spots at once when it is next stepped.
   */
  shelter(spots: readonly SpotDef[] | null): void;
  /** Sheltering, and everyone stands on the spot it was sent to. */
  readonly sheltered: boolean;
  dispose(): void;
}

const TAU = Math.PI * 2;

const IDLE = 0;
const WALK = 1;
const CHAT = 2;
const DODGE = 3;
const BACK = 4;
/** On its way to the spot it shelters at, or standing there (`Band.shelter`). */
const SHELTER = 5;
const STATE_NAMES = ['idle', 'walk', 'chat', 'dodge', 'back', 'shelter'] as const;

/** Seconds a being stays at a spot of each kind: [least, most]. */
const STAY: Record<SpotKind, readonly [number, number]> = {
  idle: [3, 7],
  tend: [6, 12],
  mend: [5, 9],
  carry: [1.5, 3],
  rest: [10, 20],
  gaze: [8, 14],
  burrow: [6, 14],
};
const ACT_OF: Record<SpotKind, number> = {
  idle: ACT.none,
  tend: ACT.tend,
  mend: ACT.mend,
  carry: ACT.none,
  rest: ACT.rest,
  gaze: ACT.gaze,
  burrow: ACT.none,
};

/** How far a being in its burrow's mouth stands out of it (`Pose.sink`). */
const PEEK = 0.42;
/** Seconds of the rover's path a being looks along; longer when motion is to stay calm. */
const HORIZON = 1.3;
const HORIZON_CALM = 2.4;
/** Free metres kept between a being and the hull's side when it steps out of the way. */
const BERTH = 0.9;
/** Never drawn nearer the hull than this (rule 2). */
const HARD_GAP = 0.3;
/** A being steps aside no faster than this, m/s; calm: when motion is reduced. */
const DODGE_SPEED = 9;
const DODGE_SPEED_CALM = 4.5;
/** A rover that has stopped holds a being's eye this long, seconds; then the day goes on round it. */
const ATTENTION = 5;
/** How far outside its place a being may step to get out of the way, metres. */
const SLACK = 8;
/** Height of the rover's chassis centre above its wheel bottoms at rest, metres. */
const RIDE = 0.87;
/** A band that has not been stepped for this long was asleep (or its site was), seconds of game time. */
const NAP = 0.5;
/** One that has to share a shelter spot stands this far off it, metres. */
const BESIDE = 1.1;

class Member {
  herd!: Herd;
  slot = -1;
  radius = 0.4;
  /** How far anything drawn of it reaches from where it stands: what the hull is kept clear of. */
  girth = 0.4;
  top = 1;
  speed = 1;
  strideLength = 1;
  hopTime = 0;
  wheel = 0.5;
  sideways = false;
  floats = false;
  react: Reaction = 'wave';
  notice = 22;

  x = 0;
  y = 0;
  z = 0;
  heading = 0;
  state = IDLE;
  timer = 0;
  spot = -1;
  /** The stretch of path being walked: up to four points, x and z. */
  path = new Float32Array(8);
  pathLength = 0;
  pathAt = 0;
  partner = -1;
  /** Where it was when it first stepped aside, and whether that was a spot it stood at. */
  safeX = 0;
  safeZ = 0;
  side = 0;
  calm = 0;
  /** Seconds it still keeps below after the rover's path left its burrow. */
  hide = 0;
  /** Seconds since it first noticed the rover this time, and since the rover last moved while it looked on. */
  greeted = 0;
  rapt = 0;
  watching = false;
  /** In its burrow's mouth. */
  holed = false;
  /** The shelter spot it was sent to (`Band.shelter`), or -1; and where by it it stands. */
  haven = -1;
  havenX = 0;
  havenZ = 0;
  /** How far from the place's middle it may go, metres: the disc and the slack, and as far as its shelter while it has one. */
  reach = 0;
  pose: Pose = blankPose();
}

const _m = { x: 0, z: 0 };
/** Herds that have been found full. */
const crowded = new WeakSet<Herd>();

/** Shortest turn from `from` to `to`, radians. */
function turn(from: number, to: number): number {
  let d = (to - from) % TAU;
  if (d > Math.PI) d -= TAU;
  else if (d < -Math.PI) d += TAU;
  return d;
}

/** Heading that faces from (x, z) towards (tx, tz). */
function headingTo(x: number, z: number, tx: number, tz: number): number {
  return Math.atan2(-(tx - x), -(tz - z));
}

function mulberry(seed: number): () => number {
  let a = (Math.imul(seed | 0, 2654435761) ^ 0x9e3779b9) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A way from a to b round the claimed footprints: up to three detours, each a point beside
 * the footprint the straight line would cross. Writes x, z pairs to `out` (the last is b) and
 * returns how many points. A footprint that holds either end is walked into (a door). `extra`
 * is one more round thing to walk round (the rover, when it is parked in the way).
 */
function planPath(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  claims: readonly number[],
  clearance: number,
  out: Float32Array,
  extraX = 0,
  extraZ = 0,
  extraRadius = 0,
): number {
  let count = 1;
  out[0] = bx;
  out[1] = bz;
  for (let pass = 0; pass < 3; pass++) {
    const tx = out[0];
    const tz = out[1];
    const dx = tx - ax;
    const dz = tz - az;
    const lengthSq = dx * dx + dz * dz;
    if (lengthSq < 1e-4) break;
    let firstT = Infinity;
    let hitX = 0;
    let hitZ = 0;
    const total = claims.length + (extraRadius > 0 ? 3 : 0);
    for (let i = 0; i < total; i += 3) {
      const own = i < claims.length;
      const cx = own ? claims[i] : extraX;
      const cz = own ? claims[i + 1] : extraZ;
      const keep = (own ? claims[i + 2] : extraRadius) + clearance;
      // A footprint that holds the far end cannot be walked round; one that holds the near end
      // is a door being left. The rover is walked round even from right beside it.
      if (Math.hypot(bx - cx, bz - cz) < keep || (own && Math.hypot(ax - cx, az - cz) < keep)) continue;
      const t = ((cx - ax) * dx + (cz - az) * dz) / lengthSq;
      if (t <= 0 || t >= 1 || t >= firstT) continue;
      const px = ax + dx * t;
      const pz = az + dz * t;
      const off = Math.hypot(px - cx, pz - cz);
      if (off >= keep) continue;
      firstT = t;
      // Beside the footprint, on the side the line already passes.
      let ox = px - cx;
      let oz = pz - cz;
      if (off < 1e-3) {
        const length = Math.sqrt(lengthSq);
        ox = -dz / length;
        oz = dx / length;
      } else {
        ox /= off;
        oz /= off;
      }
      hitX = cx + ox * (keep + 0.35);
      hitZ = cz + oz * (keep + 0.35);
    }
    if (firstT === Infinity || count >= 4) break;
    for (let i = count * 2 - 1; i >= 0; i--) out[i + 2] = out[i];
    out[0] = hitX;
    out[1] = hitZ;
    count++;
  }
  return count;
}

export function createBand(ctx: GameContext, opts: BandOptions): Band {
  const keepOff = opts.keepOff;
  const [cx, cz] = opts.center;
  const radius = opts.radius;
  const wake = opts.wake ?? STREAM.siteWake;
  const spots = opts.spots;
  const taken = new Int16Array(Math.max(1, spots.length)).fill(-1);
  const random = mulberry(opts.seed);
  const reduced = ctx.reducedMotion;
  const horizon = reduced ? HORIZON_CALM : HORIZON;
  const dodgeSpeed = reduced ? DODGE_SPEED_CALM : DODGE_SPEED;
  const gravity = Math.abs(ctx.physics.gravityAt(cx, cz)) || 7.5;
  const members: Member[] = [];
  const stats: BandStats = { members: 0, stepped: 0, dodging: 0, pushes: 0, lifts: 0 };
  let frame = 0;
  /** How far from the middle a member may go when it has no shelter to go to: the disc, and the slack it steps aside by. */
  const home = radius + SLACK;
  /** Where everyone is sent while they shelter (`shelter`), or null: the day goes on. */
  let refuge: readonly SpotDef[] | null = null;
  /** The band was not stepped on its last turn, and when it last was (game time): one that wakes sheltering is put on its spots. */
  let dozed = true;
  let turned = -Infinity;

  const heightAt = (x: number, z: number): number => ctx.terrain.heightAt(x, z);

  /* --------------------------------------------------------------- muster */
  let nextSpot = 0;
  for (const group of opts.members) {
    const species = group.herd.species;
    const def = species.def;
    for (let n = 0; n < group.count; n++) {
      // Everyone starts at a spot of their own while there are any, otherwise on free ground near the middle.
      let sx = cx;
      let sz = cz;
      let found = nextSpot < spots.length;
      if (found) {
        sx = spots[nextSpot].x;
        sz = spots[nextSpot].z;
      } else {
        for (let tries = 0; tries < 16 && !found; tries++) {
          const a = random() * TAU;
          const r = Math.sqrt(random()) * radius * 0.7;
          sx = cx + Math.cos(a) * r;
          sz = cz + Math.sin(a) * r;
          found = keepOff.open(sx, sz, species.radius);
        }
      }
      // Nowhere to stand: one fewer, rather than one on a road.
      if (!found) continue;
      const slot = group.herd.take(cx, heightAt(cx, cz), cz, radius + Math.max(SLACK, opts.reach ?? 0) + 2);
      if (slot < 0) {
        // Said once per herd: a band that comes out short is easy to miss.
        if (!crowded.has(group.herd)) {
          crowded.add(group.herd);
          console.warn(`[zemanister] the herd of "${def.id}" is full (${group.herd.capacity}): some were left out; give it a larger capacity in createBeings`);
        }
        break;
      }
      const m = new Member();
      m.herd = group.herd;
      m.slot = slot;
      if (nextSpot < spots.length) {
        m.spot = nextSpot;
        taken[nextSpot] = members.length;
        nextSpot++;
      }
      const scale = 0.9 + random() * 0.22;
      m.pose.scale = scale;
      m.pose.phase = random() * TAU;
      m.radius = species.radius * scale;
      m.girth = species.girth * scale + gaitSway(species);
      m.top = species.top * scale;
      const gait = def.gait.kind;
      m.speed = (def.gait.speed ?? (gait === 'hop' ? 1.5 : gait === 'drift' ? 0.9 : gait === 'slither' ? 1.0 : gait === 'roll' ? 1.8 : 1.2)) * (0.85 + random() * 0.3);
      m.strideLength = Math.max(0.35, species.h * 0.9);
      const hop = def.gait.hop ?? species.h * 0.45;
      m.hopTime = gait === 'hop' ? Math.max(0.35, 2 * Math.sqrt((2 * hop) / gravity)) : 0;
      m.wheel = Math.max(0.2, species.h * 0.5);
      m.sideways = def.gait.sideways === true;
      m.floats = gait === 'glide' || gait === 'drift';
      m.react = def.manner?.react ?? 'wave';
      m.notice = def.manner?.notice ?? 22;
      m.reach = home;
      m.x = sx;
      m.z = sz;
      m.y = heightAt(sx, sz);
      m.heading = random() * TAU;
      m.timer = 1 + random() * 6;
      if (m.spot >= 0) settleAt(m, true);
      members.push(m);
    }
  }
  stats.members = members.length;

  /** Take up the attitude of the spot a member has reached. */
  function settleAt(m: Member, first = false): void {
    const spot = spots[m.spot];
    const [lo, hi] = STAY[spot.kind];
    // Back in its place (it may have come from a shelter outside it).
    m.reach = home;
    m.state = IDLE;
    m.timer = (lo + random() * (hi - lo)) * (first ? random() : 1);
    m.pose.act = ACT_OF[spot.kind];
    m.holed = spot.kind === 'burrow';
    if (first) {
      m.heading = faceOf(m, spot);
      if (m.holed) m.pose.sink = PEEK;
    }
  }

  function faceOf(m: Member, spot: SpotDef | null): number {
    const at = spot?.faceAt ?? opts.faceAt;
    if (at) return headingTo(m.x, m.z, at[0], at[1]);
    if (spot) return headingTo(m.x, m.z, cx, cz);
    return m.heading;
  }

  function leaveSpot(m: Member): void {
    if (m.spot >= 0 && taken[m.spot] === members.indexOf(m)) taken[m.spot] = -1;
    m.spot = -1;
    m.holed = false;
  }

  function routeTo(m: Member, x: number, z: number): void {
    // A rover that stands about is one more thing to walk round, as wide as the berth it is given.
    const parked = rover.on && rover.speed < 1.5 ? rover.halfLength + 1.2 + BERTH : 0;
    m.pathLength = planPath(m.x, m.z, x, z, keepOff.claims, m.radius + 0.25, m.path, rover.x, rover.z, parked);
    m.pathAt = 0;
  }

  /** Pick the next thing to do: another spot, or a chat with a neighbour. */
  function choose(m: Member, index: number): void {
    if (opts.rooted || spots.length === 0) {
      m.timer = 4 + random() * 6;
      return;
    }
    // A chat: walk up to someone who is standing about nearby.
    if (random() < 0.16) {
      for (let tries = 0; tries < 3; tries++) {
        const j = Math.floor(random() * members.length);
        const other = members[j];
        if (j === index || other.state !== IDLE || other.partner >= 0 || other.holed || other.timer < 3) continue;
        const gap = Math.hypot(other.x - m.x, other.z - m.z);
        if (gap > 12 || gap < 0.1) continue;
        const reach = m.radius + other.radius + 0.45;
        const px = other.x + ((m.x - other.x) / gap) * reach;
        const pz = other.z + ((m.z - other.z) / gap) * reach;
        if (!keepOff.open(px, pz, m.radius * 0.5)) continue;
        leaveSpot(m);
        m.partner = j;
        other.partner = index;
        other.timer = Math.max(other.timer, gap / m.speed + 6);
        routeTo(m, px, pz);
        m.state = WALK;
        m.pose.act = ACT.none;
        return;
      }
    }
    const from = m.spot >= 0 ? spots[m.spot].kind : 'idle';
    let best = -1;
    let bestScore = -Infinity;
    for (let i = 0; i < spots.length; i++) {
      if (taken[i] >= 0 || i === m.spot) continue;
      const spot = spots[i];
      // Not where the rover has parked itself, nor within the berth it is walked round by.
      if (rover.on && rover.speed < 2.5 && Math.hypot(spot.x - rover.x, spot.z - rover.z) < rover.halfLength + 1.2 + BERTH + m.radius + 0.6) continue;
      const distance = Math.hypot(spot.x - m.x, spot.z - m.z);
      // Carriers go to and fro between carrying spots; everyone else likes a change and a short walk.
      let score = random() * 3 - distance * 0.06;
      if (from === 'carry' && spot.kind === 'carry') score += 2.5;
      if (spot.kind === from && from !== 'carry') score -= 1;
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    if (best < 0) {
      m.timer = 2 + random() * 4;
      return;
    }
    leaveSpot(m);
    m.spot = best;
    taken[best] = index;
    routeTo(m, spots[best].x, spots[best].z);
    m.state = WALK;
    m.pose.act = ACT.none;
  }

  /** Move towards a point; true once there. Keeps stride, spin, pace and heading. */
  function advance(m: Member, tx: number, tz: number, speed: number, step: number, faceTravel: boolean): boolean {
    const dx = tx - m.x;
    const dz = tz - m.z;
    const distance = Math.hypot(dx, dz);
    const move = speed * step;
    const arrived = distance <= Math.max(move, 0.04);
    const go = arrived ? distance : move;
    if (distance > 1e-4) {
      m.x += (dx / distance) * go;
      m.z += (dz / distance) * go;
      if (faceTravel) {
        let want = Math.atan2(-dx, -dz);
        if (m.sideways) {
          // Square to the path, turning whichever way is shorter.
          const left = want + Math.PI / 2;
          const right = want - Math.PI / 2;
          want = Math.abs(turn(m.heading, left)) < Math.abs(turn(m.heading, right)) ? left : right;
        }
        m.heading += turn(m.heading, want) * Math.min(1, step * 9);
      }
    }
    m.y = heightAt(m.x, m.z);
    const pose = m.pose;
    pose.stride += m.hopTime > 0 ? step / m.hopTime : go / m.strideLength;
    pose.spin += go / m.wheel;
    const pace = speed / m.speed;
    pose.pace += (pace - pose.pace) * Math.min(1, step * 8);
    return arrived;
  }

  function stand(m: Member, step: number): void {
    const pose = m.pose;
    pose.pace += (0 - pose.pace) * Math.min(1, step * 6);
    if (m.hopTime > 0 && pose.pace < 0.05) pose.stride = Math.round(pose.stride);
    // A roller comes to rest the right way up.
    if (pose.spin !== 0) {
      const upright = Math.round(pose.spin / TAU) * TAU;
      pose.spin += (upright - pose.spin) * Math.min(1, step * 5);
    }
  }

  /** The rover as the band sees it. `sweepWidth` and `sweepLength`: half the hull's extent across and along the way it is MOVING (a sliding rover sweeps a wider path than it is wide). */
  const rover = { on: false, air: false, x: 0, y: 0, z: 0, fx: 0, fz: -1, dx: 0, dz: -1, speed: 0, vy: 0, halfWidth: 1, halfLength: 1.5, sweepWidth: 1, sweepLength: 1.5, bottom: 0, top: 2 };

  function readRover(): void {
    const r = ctx.rover;
    rover.on = !!r && !r.stowed;
    if (!r) return;
    rover.air = !r.grounded;
    rover.x = r.position.x;
    rover.y = r.position.y;
    rover.z = r.position.z;
    // Its axes from the attitude it is drawn in this frame (`forward` is a frame old when a
    // world's systems run, which is before the rover's): forward is -Z of its own space.
    const q = r.quaternion;
    const forwardX = -2 * (q.x * q.z + q.w * q.y);
    const forwardY = -2 * (q.y * q.z - q.w * q.x);
    const forwardZ = 2 * (q.x * q.x + q.y * q.y) - 1;
    const rightY = 2 * (q.x * q.y + q.w * q.z);
    const upY = 1 - 2 * (q.x * q.x + q.z * q.z);
    const fl = Math.hypot(forwardX, forwardZ);
    if (fl > 0.05) {
      rover.fx = forwardX / fl;
      rover.fz = forwardZ / fl;
    }
    rover.speed = Math.hypot(r.velocity.x, r.velocity.z);
    rover.vy = r.velocity.y;
    if (rover.speed > 0.6) {
      rover.dx = r.velocity.x / rover.speed;
      rover.dz = r.velocity.z / rover.speed;
    } else {
      rover.dx = rover.fx;
      rover.dz = rover.fz;
    }
    rover.halfWidth = r.footprint.halfWidth;
    rover.halfLength = r.footprint.halfLength;
    const straight = Math.abs(rover.fx * rover.dx + rover.fz * rover.dz);
    const sideways = Math.abs(rover.fx * rover.dz - rover.fz * rover.dx);
    rover.sweepWidth = rover.halfWidth * straight + rover.halfLength * sideways;
    rover.sweepLength = rover.halfLength * straight + rover.halfWidth * sideways;
    // The hull's lowest and highest points in the scene, from the chassis centre: a hull that
    // noses down or rolls reaches lower at one end and higher at the other.
    const lean = rover.halfLength * Math.abs(forwardY) + rover.halfWidth * Math.abs(rightY);
    const under = upY * (r.footprint.bottom - RIDE);
    const over = upY * (r.footprint.top - RIDE);
    rover.bottom = r.position.y + Math.min(under, over) - lean;
    rover.top = r.position.y + Math.max(under, over) + lean;
  }

  /** The rover's hull passes clear over a member's head (it is in the air). */
  function overhead(m: Member): boolean {
    return rover.bottom > m.y + m.pose.rise + m.top + HARD_GAP;
  }

  /**
   * The hull is in the air over a member's head and will still be when it has gone by. A hull
   * that is coming down on the place is a rover arriving: it is stepped out from under.
   */
  function passesOver(m: Member, along: number): boolean {
    if (!overhead(m)) return false;
    if (!rover.air) return true;
    const t = Math.min(horizon, Math.max(0, along + rover.sweepLength + m.radius) / Math.max(rover.speed, 1));
    return rover.bottom + rover.vy * t - 0.5 * gravity * t * t > m.y + m.pose.rise + m.top + HARD_GAP;
  }

  /** The member has jumped clear over the hull. */
  function above(m: Member): boolean {
    return m.y + m.pose.rise > rover.top + HARD_GAP;
  }

  /** Is (x, z) ground `m` may step onto: its place and the slack round it, and as far out as the shelter it has been sent to. */
  function withinPlace(m: Member, x: number, z: number): boolean {
    const dx = x - cx;
    const dz = z - cz;
    return dx * dx + dz * dz < m.reach * m.reach;
  }

  /**
   * Rule 1. If the rover's path over the next moments comes near, start (or keep) walking out
   * of it. Returns true while the member is under threat.
   */
  function avoid(m: Member, step: number): boolean {
    const rx = m.x - rover.x;
    const rz = m.z - rover.z;
    const along = rx * rover.dx + rz * rover.dz;
    // To the left of the path is positive.
    const across = rx * -rover.dz + rz * rover.dx;
    // Wide and long enough that one who is out of it, claws, wings and broom, is clear of rule 2.
    const clear = m.girth + HARD_GAP + 0.2;
    const reach = rover.sweepLength + Math.max(1.2, clear) + rover.speed * horizon;
    const half = rover.sweepWidth + Math.max(m.radius + BERTH, clear) + (reduced ? 0.4 : 0);
    const behind = -(rover.sweepLength + Math.max(m.radius + 0.6, clear));
    if (along < behind || along > reach || Math.abs(across) >= half || passesOver(m, along)) return false;

    if (m.holed && m.state === IDLE) {
      // In its burrow's mouth: it goes below, and comes up again when the coast is clear.
      m.hide = 1.6;
      m.pose.sink += (1 - m.pose.sink) * Math.min(1, step * 14);
      return false;
    }
    if (m.state !== DODGE) {
      if (m.state !== BACK) {
        m.safeX = m.x;
        m.safeZ = m.z;
      }
      m.side = across >= 0 ? 1 : -1;
      m.state = DODGE;
      if (m.partner >= 0) {
        const other = members[m.partner];
        if (other) other.partner = -1;
        m.partner = -1;
      }
    }
    // Out to the side it is already on (straight out, further out, or out and along the path a
    // little); the other side if all that ground is taken and there is time to cross; up if not.
    const out = half + 0.5;
    const arrive = Math.max(0.08, (along - rover.sweepLength - m.radius) / Math.max(rover.speed, 1));
    let found = false;
    for (let attempt = 0; attempt < 8 && !found; attempt++) {
      const side = attempt < 4 ? m.side : -m.side;
      const way = attempt & 3;
      const want = side * (out + (way === 1 ? 1.4 : way >= 2 ? 0.3 : 0));
      const ahead = along + (way === 2 ? 1.7 : way === 3 ? -1.7 : 0);
      const ex = rover.x + rover.dx * ahead - rover.dz * want;
      const ez = rover.z + rover.dz * ahead + rover.dx * want;
      if (!withinPlace(m, ex, ez) || !keepOff.open(ex, ez, m.radius * 0.6)) continue;
      // Crossing in front of the rover is only for when there is time to.
      if (attempt >= 4 && (Math.abs(across) + out) / dodgeSpeed > arrive * 0.8) continue;
      m.side = side;
      _m.x = ex;
      _m.z = ez;
      found = true;
    }
    if (!found && rover.speed < 2.5) {
      // Hemmed in beside a rover that is hardly moving: back straight away from it instead.
      const gap = Math.hypot(rx, rz) || 1;
      const ex = m.x + (rx / gap) * (out + 0.6);
      const ez = m.z + (rz / gap) * (out + 0.6);
      if (withinPlace(m, ex, ez) && keepOff.open(ex, ez, m.radius * 0.6)) {
        _m.x = ex;
        _m.z = ez;
        found = true;
      }
    }
    if (found) {
      const distance = Math.hypot(_m.x - m.x, _m.z - m.z);
      const speed = Math.min(dodgeSpeed, Math.max(m.speed * 1.6, distance / Math.max(0.1, arrive * 0.75)));
      advance(m, _m.x, _m.z, speed, step, speed > m.speed * 2.2);
      if (speed <= m.speed * 2.2) m.heading += turn(m.heading, headingTo(m.x, m.z, rover.x, rover.z)) * Math.min(1, step * 6);
    } else {
      stand(m, step);
      if (along < rover.sweepLength + m.radius + 2.5 + rover.speed * 0.35) {
        // Nowhere to go: jump clear as the hull arrives.
        const need = rover.top + 0.45 - m.y;
        if (m.pose.rise === 0) stats.lifts++;
        m.pose.rise += (need - m.pose.rise) * Math.min(1, step * 14);
      }
    }
    m.calm = 0;
    return true;
  }

  /** Rule 2. Never inside the hull: beside it, or over it. */
  function keepClear(m: Member): void {
    const rx = m.x - rover.x;
    const rz = m.z - rover.z;
    // In the hull's own frame: right is (-fz, fx).
    const lx = rx * -rover.fz + rz * rover.fx;
    const lz = rx * rover.fx + rz * rover.fz;
    const ex = rover.halfWidth + m.girth + HARD_GAP;
    const ez = rover.halfLength + m.girth + HARD_GAP;
    if (Math.abs(lx) >= ex || Math.abs(lz) >= ez) return;
    if (m.pose.sink >= 0.98 || overhead(m) || above(m)) return;
    stats.pushes++;
    m.calm = 0;
    if (m.holed && m.state === IDLE) {
      m.hide = 1.6;
      m.pose.sink = 1;
      return;
    }
    if (m.state !== DODGE && m.state !== BACK) {
      m.safeX = m.x;
      m.safeZ = m.z;
    }
    const first = lx >= 0 ? 1 : -1;
    for (let attempt = 0; attempt < 2; attempt++) {
      const side = attempt === 0 ? first : -first;
      const px = rover.x - rover.fz * side * ex + rover.fx * lz;
      const pz = rover.z + rover.fx * side * ex + rover.fz * lz;
      if (!keepOff.open(px, pz, m.radius * 0.5)) continue;
      m.x = px;
      m.z = pz;
      m.y = heightAt(px, pz);
      m.state = DODGE;
      m.side = side;
      return;
    }
    if (m.pose.rise === 0) stats.lifts++;
    m.state = DODGE;
    m.pose.rise = Math.max(m.pose.rise, rover.top + 0.45 - m.y);
  }

  /** Is the rover (as it stands) on or about to be on this point, for one of radius `r` who reaches `girth`? */
  function threatened(x: number, z: number, r: number, girth: number): boolean {
    const rx = x - rover.x;
    const rz = z - rover.z;
    const along = rx * rover.dx + rz * rover.dz;
    const across = rx * -rover.dz + rz * rover.dx;
    const clear = girth + HARD_GAP + 0.4;
    return (
      along > -(rover.sweepLength + Math.max(r + 1, clear)) &&
      along < rover.sweepLength + Math.max(1.6, clear) + rover.speed * horizon &&
      Math.abs(across) < rover.sweepWidth + Math.max(r + BERTH + 0.4, clear)
    );
  }

  /**
   * Sheltering (`Band.shelter`), and the rover's path is clear of it: hurry to the spot it was
   * sent to, at the pace it steps aside at, and stand there facing where the spot says. One
   * that has just stepped out of the rover's way goes on once the rover has gone by, and waits
   * beside it for as long as the rover stands on the spot itself.
   */
  function takeShelter(m: Member, spot: SpotDef, dt: number): void {
    if (m.state === DODGE) {
      m.calm += dt;
      stand(m, dt);
      m.heading += turn(m.heading, headingTo(m.x, m.z, rover.x, rover.z)) * Math.min(1, dt * 5);
      if (m.calm > 0.9 && !threatened(m.havenX, m.havenZ, m.radius, m.girth)) {
        routeTo(m, m.havenX, m.havenZ);
        m.state = SHELTER;
      }
      return;
    }
    if (m.pathAt < m.pathLength) {
      if (advance(m, m.path[m.pathAt * 2], m.path[m.pathAt * 2 + 1], dodgeSpeed, dt, true)) m.pathAt++;
      return;
    }
    stand(m, dt);
    m.heading += turn(m.heading, faceOf(m, spot)) * Math.min(1, dt * 4);
  }

  /** Stand a sheltering member on its spot at once, as it will be found there: nobody saw it go. */
  function putInShelter(m: Member, spot: SpotDef): void {
    m.x = m.havenX;
    m.z = m.havenZ;
    m.y = heightAt(m.x, m.z);
    m.heading = faceOf(m, spot);
    m.state = SHELTER;
    m.pathLength = m.pathAt = 0;
    m.pose.rise = 0;
    m.pose.pace = 0;
  }

  function step(m: Member, index: number, dt: number, elapsed: number): void {
    const pose = m.pose;
    const ease = Math.min(1, dt * 5);
    const near = rover.on ? Math.hypot(m.x - rover.x, m.z - rover.z) : Infinity;

    const hidden = pose.sink >= 0.98;
    // One that is below in its burrow still listens for the rover: it stays down while the hull is over the hole.
    const menaced = rover.on && (!hidden || (m.holed && m.state === IDLE)) && near < 60 && avoid(m, dt);
    if (menaced) stats.dodging++;

    // The rover holds its eye while it moves, and for a few seconds after it has stopped.
    const noticed = near < m.notice;
    if (!noticed) {
      m.watching = false;
      m.rapt = 0;
    } else {
      if (!m.watching) m.greeted = 0;
      m.watching = true;
      m.greeted += dt;
      m.rapt = rover.speed > 1 ? 0 : m.rapt + dt;
    }
    const attending = noticed && m.rapt < ATTENTION;

    if (!menaced) {
      // The jump comes down once the hull is from under it.
      if (pose.rise > 0) pose.rise = Math.max(0, pose.rise - dt * 3.5);
      if (refuge && m.haven >= 0) {
        // Sent to shelter: the day waits.
        takeShelter(m, refuge[m.haven], dt);
      } else if (m.state === DODGE) {
        m.calm += dt;
        stand(m, dt);
        m.heading += turn(m.heading, headingTo(m.x, m.z, rover.x, rover.z)) * Math.min(1, dt * 5);
        if (m.calm > 0.9 && !threatened(m.safeX, m.safeZ, m.radius, m.girth)) {
          routeTo(m, m.safeX, m.safeZ);
          m.state = BACK;
        } else if (m.calm > ATTENTION + 1) {
          // The rover has settled where it stood: find something else to do.
          leaveSpot(m);
          m.state = IDLE;
          m.pose.act = ACT.none;
          m.timer = 0.3 + random();
        }
      } else if (m.state === BACK) {
        const tx = m.path[m.pathAt * 2];
        const tz = m.path[m.pathAt * 2 + 1];
        if (advance(m, tx, tz, m.speed * 1.15, dt, true) && ++m.pathAt >= m.pathLength) {
          // Home again: pick up the day where it left off.
          if (m.spot >= 0 && Math.hypot(spots[m.spot].x - m.x, spots[m.spot].z - m.z) < 0.6) settleAt(m);
          else if (m.spot >= 0) {
            routeTo(m, spots[m.spot].x, spots[m.spot].z);
            m.state = WALK;
          } else {
            m.state = IDLE;
            m.timer = 1 + random() * 3;
          }
        }
      } else if (m.state === WALK) {
        const tx = m.path[m.pathAt * 2];
        const tz = m.path[m.pathAt * 2 + 1];
        const slow = rover.on && rover.speed < 2.5;
        if (slow && near < 16 && threatened(m.path[m.pathLength * 2 - 2], m.path[m.pathLength * 2 - 1], m.radius, m.girth)) {
          // The rover stands where the way ends: think again.
          if (m.partner >= 0) {
            const other = members[m.partner];
            if (other && other.partner === index) other.partner = -1;
            m.partner = -1;
          }
          leaveSpot(m);
          m.state = IDLE;
          m.timer = 0.4 + random();
        } else if (slow && near < 7 && attending) {
          // Stop and look while the rover idles right beside the way.
          stand(m, dt);
          m.heading += turn(m.heading, headingTo(m.x, m.z, rover.x, rover.z)) * Math.min(1, dt * 4);
        } else if (advance(m, tx, tz, m.speed, dt, true) && ++m.pathAt >= m.pathLength) {
          if (m.partner >= 0) {
            const other = members[m.partner];
            if (other && other.partner === index && other.state === IDLE) {
              m.state = CHAT;
              other.state = CHAT;
              m.timer = other.timer = 4 + random() * 4;
              m.pose.act = other.pose.act = ACT.chat;
            } else {
              m.partner = -1;
              m.state = IDLE;
              m.timer = 1 + random() * 2;
            }
          } else if (m.spot >= 0) settleAt(m);
          else {
            m.state = IDLE;
            m.timer = 2 + random() * 3;
          }
        }
      } else {
        // IDLE or CHAT: standing somewhere, doing something.
        stand(m, dt);
        m.timer -= dt;
        const other = m.state === CHAT && m.partner >= 0 ? members[m.partner] : null;
        let face = other ? headingTo(m.x, m.z, other.x, other.z) : faceOf(m, m.spot >= 0 ? spots[m.spot] : null);
        // Notice the rover: turn to it, greet it, or shrink from it.
        let wave = 0;
        let duck = 0;
        if (m.hide > 0) m.hide -= dt;
        let sink = m.holed ? (m.hide > 0 ? 1 : PEEK) : 0;
        let settle = 1;
        if (attending) {
          face = headingTo(m.x, m.z, rover.x, rover.z);
          settle = 0;
          if (m.react === 'wave') wave = m.greeted < 3.2 ? 1 : 0;
          else if (m.react === 'bob') wave = m.greeted < 2.4 ? 0.55 : 0;
          else if (m.react === 'duck' && near < 11) {
            if (m.holed) sink = 1;
            else duck = 1;
          }
          // Nobody starts a walk under the rover's nose.
          if (near < 9 && m.timer < 1) m.timer = 1;
        }
        m.heading += turn(m.heading, face) * Math.min(1, dt * (attending ? 4 : 2.5));
        pose.settle += (settle - pose.settle) * ease;
        pose.wave += (wave - pose.wave) * ease;
        pose.duck += (duck - pose.duck) * Math.min(1, dt * (reduced ? 2.5 : 7));
        pose.sink += (sink - pose.sink) * Math.min(1, dt * (sink > pose.sink ? (reduced ? 5 : 9) : reduced ? 2 : 3));
        if (m.timer <= 0) {
          if (m.state === CHAT) {
            if (other && other.partner === index) {
              other.partner = -1;
              other.state = IDLE;
              other.timer = 1 + random() * 3;
              other.pose.act = other.spot >= 0 ? ACT_OF[spots[other.spot].kind] : ACT.none;
            }
            m.partner = -1;
            m.state = IDLE;
            m.pose.act = ACT.none;
            m.timer = 0.5 + random();
          } else if (pose.sink < PEEK + 0.1 || !m.holed) {
            choose(m, index);
          }
        }
      }
    }

    if (m.state !== IDLE && m.state !== CHAT) {
      // On the move: out of the hole, upright, nothing in hand.
      pose.settle += (0 - pose.settle) * ease;
      pose.wave += (0 - pose.wave) * ease;
      pose.duck += (0 - pose.duck) * ease;
      pose.sink += (0 - pose.sink) * Math.min(1, dt * 6);
    }

    if (rover.on && near < 9) keepClear(m);

    present(m, elapsed);
  }

  /** Hand a member's pose to its herd. */
  function present(m: Member, elapsed: number): void {
    const pose = m.pose;
    pose.x = m.x;
    pose.y = m.y;
    pose.z = m.z;
    pose.heading = m.heading;
    pose.time = elapsed;
    m.herd.write(m.slot, pose);
  }

  const herds: Herd[] = [];
  for (const group of opts.members) if (!herds.includes(group.herd)) herds.push(group.herd);
  const eye = new THREE.Vector3();
  // Everyone is drawn where they stand from the start: a band that is made asleep is still there to be seen.
  for (const m of members) {
    m.pose.settle = m.spot >= 0 ? 1 : 0;
    present(m, 0);
  }
  for (const herd of herds) herd.flush();

  return {
    stats,
    update(dt, elapsed) {
      stats.stepped = 0;
      stats.dodging = 0;
      readRover();
      const fx = ctx.rover ? rover.x : ctx.camera.position.x;
      const fz = ctx.rover ? rover.z : ctx.camera.position.z;
      // Asleep: nobody near enough to see anyone move.
      if (wake > 0 && Math.hypot(fx - cx, fz - cz) > radius + wake) {
        dozed = true;
        return;
      }
      // Awake again (or its site is, which does not turn it at all while it sleeps): sent to
      // shelter meanwhile, everyone is found on their spots.
      if (elapsed - turned > NAP) dozed = true;
      turned = elapsed;
      if (dozed) {
        dozed = false;
        if (refuge) {
          for (let i = 0; i < members.length; i++) {
            if (members[i].haven >= 0) putInShelter(members[i], refuge[members[i].haven]);
          }
        }
      }
      frame++;
      eye.copy(ctx.camera.position);
      for (let i = 0; i < members.length; i++) {
        const m = members[i];
        const seen = Math.min(Math.hypot(m.x - eye.x, m.z - eye.z), rover.on ? Math.hypot(m.x - rover.x, m.z - rover.z) : Infinity);
        // Far from every eye, a being is stepped less often, with the time it missed.
        const every = m.state === DODGE || seen < 45 ? 1 : seen < 90 ? 2 : seen < 150 ? 4 : 8;
        if (every > 1 && (frame + i) % every !== 0) continue;
        step(m, i, Math.min(0.25, dt * every), elapsed);
        stats.stepped++;
      }
      for (const herd of herds) herd.flush();
    },
    census() {
      return members.map((m) => ({
        x: m.x,
        z: m.z,
        rise: m.pose.rise,
        radius: m.radius,
        girth: m.girth,
        top: m.top,
        state: STATE_NAMES[m.state],
        act: m.pose.act,
        heading: m.heading,
        hidden: m.pose.sink >= 0.98,
      }));
    },
    shelter(next) {
      if (next === null || next.length === 0) {
        if (refuge === null) return;
        refuge = null;
        for (const m of members) {
          m.haven = -1;
          // Where it stands is no spot of its day (and may be outside its place: it keeps its
          // reach until it is back on one). It picks a spot, and walks there at its own pace.
          if (m.state === SHELTER) {
            m.state = IDLE;
            m.timer = 0.4 + random() * 2.5;
          }
        }
        return;
      }
      refuge = next;
      /** Shelter spots somebody has been sent to. (Made once a call, which is once a wave: not per frame.) */
      const sent = new Uint8Array(next.length);
      for (let i = 0; i < members.length; i++) {
        const m = members[i];
        // The nearest spot nobody has been sent to yet; failing that, a pace off the nearest of all.
        let free = -1;
        let freeGap = Infinity;
        let any = 0;
        let anyGap = Infinity;
        for (let s = 0; s < next.length; s++) {
          const gap = Math.hypot(next[s].x - m.x, next[s].z - m.z);
          if (gap < anyGap) {
            anyGap = gap;
            any = s;
          }
          if (!sent[s] && gap < freeGap) {
            freeGap = gap;
            free = s;
          }
        }
        const spot = free >= 0 ? free : any;
        const beside = free >= 0 ? 0 : BESIDE;
        sent[spot] = 1;
        m.haven = spot;
        m.havenX = next[spot].x + Math.cos(i * 2.4) * beside;
        m.havenZ = next[spot].z + Math.sin(i * 2.4) * beside;
        m.reach = Math.max(home, Math.hypot(m.havenX - cx, m.havenZ - cz) + SLACK);
        // It drops what it was doing: its spot, its chat, its burrow.
        if (m.partner >= 0) {
          const other = members[m.partner];
          if (other) other.partner = -1;
          m.partner = -1;
        }
        leaveSpot(m);
        m.hide = 0;
        m.pose.act = ACT.none;
        // (One that is stepping out of the rover's way sets off when the rover has gone by.)
        if (m.state !== DODGE) {
          routeTo(m, m.havenX, m.havenZ);
          m.state = SHELTER;
        }
      }
    },
    get sheltered() {
      if (refuge === null) return false;
      for (let i = 0; i < members.length; i++) {
        const m = members[i];
        if (m.haven < 0 || m.state !== SHELTER || m.pathAt < m.pathLength) return false;
      }
      return true;
    },
    dispose() {
      for (const m of members) m.herd.give(m.slot);
      for (const herd of herds) herd.flush();
      members.length = 0;
      stats.members = 0;
    },
  };
}
