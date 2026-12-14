/**
 * What the big wave does to things: one push on the rover, a shove for whatever lies loose
 * in its way, and the deck chairs and parasols it goes over. (Its shape is ./form.ts, its
 * picture ./look.ts; when one comes and what is said is ../wave.ts.)
 *
 * THE ROVER. One `RoverPush`, felt in full on the wheels, with a lever that turns the nose
 * the way the water goes. Where the wave stands 0.15 m or more over the still sea and the
 * rover is in it (`wet`: how far the lifted surface stands over its wheel bottoms, whole at
 * 0.7 m), four things act along the wave's travel:
 *   slide     down the slope of the water, at nine tenths of what gravity would give: the
 *             face throws a rover shoreward, but no faster than the crest runs (it eases to
 *             nothing over the last 1 m/s below the crest's own speed); the long back lets
 *             it slip seaward;
 *   carry     towards the water's own speed. At sea that is a third of the crest's at most
 *             (a swell passes under a boat); once it has broken it is the bore's own speed
 *             wherever the water stands five eighths of its height or more;
 *   backwash  while it washes: the water runs back out at up to 4 m/s and drags at the rover;
 *   heave     up, as fast as the water under the rover is rising (the crest's speed less the
 *             rover's own, times the slope): it is lifted with the wall, not through it.
 * Along the travel no more than 24 m/s², up no more than 26, 35 in all (the rover takes 40).
 * Reckoned, not driven: a rover at the deck chairs has some 5 m of water over the sand when
 * the crest is on it, is at the bore's 8 m/s within half a second, goes with it 15 to 18 m
 * and is set down between 110 and 116 m out as the wall is spent under it. And a rover that
 * paddles in from 176 m out is taken up by the face 6 m ahead of the crest and kept on it,
 * half a metre a second slower than the crest, all the way in: still 4.7 m ahead of it at the
 * waterline.
 *
 * RULES IT KEEPS. `sample` reads nothing but its arguments and the wave's state, which
 * ../wave.ts steps with the physics; it is asked for spots the rover is not on (a put-back),
 * so what the wave did to the ROVER is worked out apart from it (`feel`). Nothing here
 * allocates per step. The physics is only asked what lies in the way every fourth step, and
 * only once the wave has reached the shoal; bodies are noted while it is asked and shoved
 * afterwards.
 *
 * WHAT THE FURNITURE COSTS. A chair or a parasol that goes over is the breakables' to topple
 * and to put back: from then on it lies loose as a prop of its own in place of its instance
 * in the row (world/props.ts, `row`), exactly as when the rover knocks it over. That is one
 * draw call a piece where it is in the picture and one in the shadow pass, until it is put
 * back out of the visitor's sight: nine pieces, 768 triangles a pass (6 chairs of 96, 3
 * parasols of 64). READ BY SCRIPT (scripts/wave.mjs, check 10, its first run): looking out to
 * sea with the beach behind the lens, a breaking wave drew 9 calls and 768 triangles over its
 * strip and its spray on high and medium, and nothing over them on low, which draws no
 * shadows. The wave's own picture is one call (./look.ts); the furniture is not in that.
 * A wave that finds them lying sends nothing over: `flattened` counts what it toppled itself.
 *
 * DEBUG: through ../wave.ts (`rover.wet`, `rover.push`, `swept`, `flattened`).
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import { WORLDS } from '../../../../config';
import type { BreakableHandle, GameContext, RoverSystem } from '../../../../types';
import { TUNING } from '../../../../vehicle/tuning';
import { FROM, WAVE, alongOf, pointAt, waveHeight, type WaveSea, type WaveState } from './form';

const WORLD = 'earth';
/** What gravity pulls with here, m/s², positive. */
const GRAVITY = Math.abs(WORLDS.earth.gravity);
const RIDE = TUNING.rideHeight;

/** The push on the rover (see the header). */
const PUSH = {
  /** Nothing is done where the wave stands lower than this over the still sea, metres. */
  floor: 0.15,
  /** The lifted surface this far over the wheel bottoms is a rover wholly in it, metres. */
  deep: 0.7,
  /** The slope is taken between two points this far either side of the rover, along the travel, metres. */
  span: 0.75,
  /** Share of gravity's own pull down the slope of the water. */
  slide: 0.9,
  /** On the face the slide eases to nothing over the last this many m/s below the crest's own speed: the water throws nothing on faster than it runs itself. Reckoned, not driven. */
  pace: 1,
  /** How firmly the rover is brought to the water's speed, 1/s: carried shoreward, and dragged back out. */
  carry: 3,
  drag: 2.2,
  /** The water's speed as a share of the crest's, on a full swell at sea; and how much of its height a broken wave needs to carry at the bore's own speed (1 / 1.6). */
  swell: 0.35,
  bore: 1.6,
  /** The fastest the water runs back out, m/s. */
  backwash: 4,
  /** How firmly the rover is brought to the rise of the water under it, 1/s. */
  heave: 6,
  /** The most along the travel, the most up, and the most in all, m/s². */
  along: 24,
  up: 26,
  most: 35,
  /** Share felt on the wheels, the lever that turns the nose with the water (metres), and how far the whip hangs towards it (rad per m/s²). */
  grounded: 1,
  lever: 0.45,
  whip: 0.015,
} as const;

/**
 * What lies loose (see the header): looked for every `every` steps, at most `count` bodies of
 * at most `mass` kg, in a box from `behind` the crest to `ahead` of it that stands `tall`
 * metres over the still sea (the wall is 6 m; a taller one may be asked for by a test); each
 * is brought to the water's speed at `grip` 1/s.
 */
const SWEEP = { every: 4, count: 16, mass: 120, behind: 12, ahead: 5, tall: 12, grip: 4 } as const;
/** A deck chair or a parasol goes over where the water stands this deep over its foot, metres. */
const FLATTEN = 0.6;
/** A piece of furniture is struck at least this fast, m/s (the bore's own speed, where that is more). */
const STRIKE = 5;

/** What the wave is doing to the rover (`feel`). */
export interface WaveFelt {
  /** Metres the wave lifts the sea by where the rover is. */
  height: number;
  /** How far the rover is in the lifted water, 0 … 1; 0 where the wave is under `PUSH.floor`. */
  wet: number;
  /** The water's height there as a share of a full wave's. */
  sigma: number;
  /** Metres the rover is ahead of the crest (behind it below zero). */
  ahead: number;
  /** The rover's speed towards the island, along the wave's travel, m/s. */
  towards: number;
}

/** A piece of beach furniture as the beach hands it over (`WaveShore` in ../wave.ts). */
export interface WaveFurniture {
  x: number;
  z: number;
  handle: BreakableHandle;
}

export interface WaveForce {
  /** What the wave did to the rover itself as of the last `feel`. One live object. */
  readonly felt: Readonly<WaveFelt>;
  /** Work `felt` out for the rover as its body stands. Applies nothing: the push does that, in the rover's own step. */
  feel(rover: RoverSystem): void;
  /** One fixed step of everything else in its way: the furniture it goes over and, once it has reached the shoal, what lies loose. */
  step(rover: RoverSystem, furniture: readonly WaveFurniture[], dt: number): void;
  /** The acceleration the push last gave, m/s². */
  readonly pushed: number;
  /** Loose bodies shoved on the last look. */
  readonly swept: number;
  /** Pieces of furniture this wave has gone over. */
  readonly flattened: number;
  /** A new wave: nothing swept, nothing flattened. */
  reset(): void;
  dispose(): void;
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

export function createWaveForce(ctx: GameContext, state: Readonly<WaveState>, sea: Readonly<WaveSea>, level: number): WaveForce {
  const { world, rapier } = ctx.physics;
  const felt: WaveFelt = { height: 0, wet: 0, sigma: 0, ahead: 0, towards: 0 };
  /** What `act` works out for a spot that is not the rover's (the push's own sample). */
  const probe: WaveFelt = { height: 0, wet: 0, sigma: 0, ahead: 0, towards: 0 };
  let pushed = 0;

  /** The speed of the water along the wave's travel where it stands `sigma` of a full wave tall, m/s: shoreward, or back out while it washes. */
  const flow = (sigma: number): number =>
    state.washing ? -PUSH.backwash * state.left : state.speed * ((1 - state.broken) * PUSH.swell * sigma + state.broken * Math.min(1, PUSH.bore * sigma));

  /**
   * The wave's doing at one point, for something there whose lowest part is at `foot` and
   * which moves at (vx, vy, vz): what it is in (`into`) and, if `push` is given, the
   * acceleration it gets, m/s².
   */
  const act = (x: number, foot: number, z: number, vx: number, vy: number, vz: number, into: WaveFelt, push: { x: number; y: number; z: number } | null): void => {
    const height = waveHeight(state, x, z);
    into.height = height;
    into.ahead = state.crest - alongOf(x, z);
    into.towards = -(vx * FROM.x + vz * FROM.z);
    into.sigma = height / sea.height;
    into.wet = height < PUSH.floor ? 0 : clamp01((level + height - foot) / PUSH.deep);
    if (!push || into.wet <= 0) return;
    const wet = into.wet;
    const slope =
      (waveHeight(state, x + FROM.x * PUSH.span, z + FROM.z * PUSH.span) - waveHeight(state, x - FROM.x * PUSH.span, z - FROM.z * PUSH.span)) / (2 * PUSH.span);
    // On the face of a crest that runs, the slide lets go as the thing nears the crest's own speed.
    // In full (13 m/s² at mid-face, against the 6 the hull's drag takes off a rover at that speed)
    // it ran a rover that had caught the wave out to the foot of the face, where there is no wave
    // left to ride. Not while it washes: the crest has stopped. Reckoned, not driven.
    const short = slope > 0 && state.speed > 0 ? clamp01((state.speed - into.towards) / PUSH.pace) : 1;
    // Along the travel (towards the island is positive): down the slope, and towards the water's own speed.
    let along = PUSH.slide * GRAVITY * slope * wet * short;
    const water = flow(into.sigma);
    if (state.washing) {
      if (water < into.towards) along += PUSH.drag * wet * (water - into.towards);
    } else if (water > into.towards) {
      along += PUSH.carry * wet * (water - into.towards);
    }
    along = Math.min(PUSH.along, Math.max(-PUSH.along, along));
    // Up with the water as it rises under it: the wave moves on at the crest's speed, the thing at its own.
    const rising = (state.speed - into.towards) * slope;
    let up = rising > vy ? Math.min(PUSH.up, PUSH.heave * wet * (rising - vy)) : 0;
    const sum = Math.hypot(along, up);
    if (sum > PUSH.most) {
      along *= PUSH.most / sum;
      up *= PUSH.most / sum;
    }
    push.x = -FROM.x * along;
    push.y = up;
    push.z = -FROM.z * along;
  };

  const push = ctx.rover.addPush({
    world: WORLD,
    grounded: PUSH.grounded,
    lever: PUSH.lever,
    whip: PUSH.whip,
    sample(p, v, target) {
      if (state.amp <= 0) {
        pushed = 0;
        return;
      }
      act(p.x, p.y - RIDE, p.z, v.x, v.y, v.z, probe, target);
      pushed = Math.hypot(target.x, target.y, target.z);
    },
  });

  /* ------------------------------------------------------------ furniture */

  let flattened = 0;
  /** Send over every chair and parasol the water now stands deep over: quietly, it is not the visitor's doing. */
  const flatten = (furniture: readonly WaveFurniture[]): void => {
    for (let i = 0; i < furniture.length; i++) {
      const item = furniture[i];
      if (item.handle.broken) continue;
      const height = waveHeight(state, item.x, item.z);
      if (height < FLATTEN) continue;
      const foot = ctx.terrain.heightAt(item.x, item.z);
      if (level + height - foot < FLATTEN) continue;
      // Struck low, from the sea, at the water's pace. (A fresh hit each: a few a wave, and whoever topples it may keep it.)
      const speed = Math.max(STRIKE, state.speed);
      item.handle.break({ point: { x: item.x, y: foot + 0.4, z: item.z }, velocity: { x: -FROM.x * speed, y: 0, z: -FROM.z * speed }, speed }, { quiet: true });
      if (item.handle.broken) flattened++;
    }
  };

  /* --------------------------------------------------------- loose things */

  // A box along the crest: as wide as the wave, from 2 m under the still sea (the sand it runs up lies higher) to over its top, from behind the crest to ahead of it.
  const deep = (SWEEP.tall + 2) / 2;
  const box = new rapier.Cuboid(WAVE.half, deep, (SWEEP.behind + SWEEP.ahead) / 2);
  // Its long side across the wave's travel: turned about the vertical so that its own z lies along the way the wave comes from.
  const turn = Math.atan2(FROM.x, FROM.z) / 2;
  const facing = { x: 0, y: Math.sin(turn), z: 0, w: Math.cos(turn) };
  const centre = { x: 0, y: level - 2 + deep, z: 0 };
  const bp = { x: 0, y: 0, z: 0 };
  const bv = { x: 0, y: 0, z: 0 };
  const shove = { x: 0, y: 0, z: 0 };
  const loose = rapier.QueryFilterFlags.EXCLUDE_FIXED | rapier.QueryFilterFlags.EXCLUDE_KINEMATIC | rapier.QueryFilterFlags.EXCLUDE_SENSORS;
  /** What the last look found. The physics cannot be changed from inside its own query: the shoving comes after. */
  const found: (RAPIER.RigidBody | null)[] = new Array<RAPIER.RigidBody | null>(SWEEP.count).fill(null);
  let foundCount = 0;
  const note = (collider: RAPIER.Collider): boolean => {
    const body = collider.parent();
    if (!body || !body.isDynamic()) return true;
    // A thing of several colliders is one thing.
    for (let i = 0; i < foundCount; i++) if (found[i] === body) return true;
    found[foundCount++] = body;
    return foundCount < SWEEP.count;
  };
  let steps = 0;
  let swept = 0;

  /** Bring one loose body towards the speed of the water it lies in. `dt` is the time since it was last looked at. It is woken: from here on it floats on the lifted sea like anything else. */
  const shoveOne = (body: RAPIER.RigidBody, dt: number): void => {
    const mass = body.mass();
    if (!(mass > 0) || mass > SWEEP.mass) return;
    body.translation(bp);
    const height = waveHeight(state, bp.x, bp.z);
    if (height < PUSH.floor) return;
    const wet = clamp01((level + height - bp.y) / PUSH.deep);
    if (wet <= 0) return;
    body.linvel(bv);
    const change = (flow(height / sea.height) + (bv.x * FROM.x + bv.z * FROM.z)) * Math.min(1, SWEEP.grip * dt) * wet * mass;
    shove.x = -FROM.x * change;
    shove.z = -FROM.z * change;
    body.applyImpulse(shove, true);
    swept++;
  };

  const sweep = (rover: RoverSystem, dt: number): void => {
    pointAt(state.crest + (SWEEP.behind - SWEEP.ahead) / 2, 0, centre);
    foundCount = 0;
    swept = 0;
    world.intersectionsWithShape(centre, facing, box, note, loose, undefined, undefined, rover.body);
    for (let i = 0; i < foundCount; i++) {
      shoveOne(found[i] as RAPIER.RigidBody, dt);
      found[i] = null;
    }
  };

  return {
    felt,
    feel(rover) {
      const body = rover.body;
      body.translation(bp);
      body.linvel(bv);
      act(bp.x, bp.y - RIDE, bp.z, bv.x, bv.y, bv.z, felt, null);
    },
    step(rover, furniture, dt) {
      steps++;
      if (steps % SWEEP.every !== 0) return;
      flatten(furniture);
      // Out at sea there is nothing loose to carry (the buoys are moored): the physics is only asked once it has reached the shoal.
      if (state.crest <= WAVE.shoal) sweep(rover, dt * SWEEP.every);
      else swept = 0;
    },
    get pushed() {
      return pushed;
    },
    get swept() {
      return swept;
    },
    get flattened() {
      return flattened;
    },
    reset() {
      swept = 0;
      flattened = 0;
      steps = 0;
      pushed = 0;
      felt.height = felt.wet = felt.sigma = felt.ahead = felt.towards = 0;
    },
    dispose() {
      push.remove();
    },
  };
}
