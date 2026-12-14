/**
 * Weather: dust devils. Three funnels of dark dust wander the open plain, each round its own
 * patch of ground, well away from every road and from every place. One of them, the one
 * nearest the middle of the world, is the big one: a landmark twice the height of the others.
 *
 * They are strong. From some way out the rover is tugged in and round; half way in the wind
 * has it and it does not get out again; at the core it is taken off its wheels, carried up
 * round the funnel, thrown about and thrown clear, and loose things near the foot go with it.
 *
 *   dressing/twister.ts        what a devil is: where, what shape, how strong
 *   dressing/twister-look.ts   how it is drawn (a few draw calls each, no shader of its own)
 *   dressing/twister-force.ts  what it does to the rover and to loose bodies
 *
 * They are heard as well: the wind of Mars's own bed rises as one comes near, with its tug,
 * and is at its height while it carries the rover (see `voice`).
 *
 * All three are there on every quality tier; detail only thins their dust and debris. With
 * reduced motion they run on a slow clock: they drift, turn, sway and churn at under half the
 * pace, the rover is carried round more slowly, and nothing shakes the camera.
 *
 * The force must run once per fixed physics step: the dressing forwards its own to
 * `fixedUpdate`. Under a host that does not, `update` keeps the same fixed cadence itself
 * (see `catchUp`).
 */
import * as THREE from 'three';
import { CONFIG, WORLDS } from '../../../config';
import { edge } from '../../../core/edge';
import type { GameContext } from '../../../types';
import type { Site } from '../../scatter/shared';
import type { Fence } from './fence';
import { wanderAt, type Twister } from './twister';
import { createTwisterForce, type TwisterForce } from './twister-force';
import { createTwisterLook, type TwisterLook } from './twister-look';

const DEVILS = 3;
/** A devil's patch: no nearer than this to another's, and its centre this far from any road's edge at the least. */
const APART = 85;
const ROAD_AWAY = 24;
/** It wanders at most this far from the middle of its patch, and needs at least this much room to exist. */
const WANDER = 30;
const ROOM = 14;
/** The clock the devils run on under reduced motion, as a share of the real one. */
const CALM = 0.4;
/**
 * Their voice is the bed's own wind, turned up (`ctx.audio.loop('wind')`): a little for a
 * devil that is merely near, from HEAR_FROM times its pull away, more with the tug, most while
 * it carries the rover, and still some while the rover is in the air after it.
 */
const HEAR_FROM = 2.2;
const NEAR_LEVEL = 0.3;
const THROWN_LEVEL = 0.55;

/** What a small devil is, and what the big one is. Lengths in metres, times in seconds. */
const SMALL = { height: 24, foot: 1.05, top: 5.4, skirt: 1.3, sway: 1.4, spin: 4.2, core: 4.2, pull: 19, lift: 8.5, ride: 2.9, rate: 4.4, fling: 28 } as const;
const BIG = { height: 48, foot: 1.9, top: 12.5, skirt: 2.3, sway: 2.6, spin: 2.5, core: 7, pull: 30, lift: 21, ride: 4.2, rate: 3, fling: 38 } as const;

export interface Weather {
  /** Where each devil is right now (the object is live), and how many are drawn. */
  readonly devils: readonly Twister[];
  readonly active: number;
  /** What they are doing to the rover: for checks. */
  readonly force: TwisterForce;
  readonly look: TwisterLook;
  /** True once something has called `fixedUpdate`: the force then no longer steps itself from `update`. */
  readonly hosted: boolean;
  applyDetail(detail: number): void;
  /** Once per fixed physics step, while the rover is on Mars. */
  fixedUpdate(dt: number): void;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

/**
 * `site` is the fenced site. `avoid` are spots a devil should not sit on top of, nor throw the
 * rover at (the finds). The patches are found, not written down: the roomiest open ground there
 * is, biggest first.
 */
export function createWeather(ctx: GameContext, site: Site, fence: Fence, parent: THREE.Object3D, avoid: readonly { x: number; z: number }[] = []): Weather {
  const terrain = ctx.terrain;
  const world = WORLDS.mars;
  const [cx, cz] = world.center;
  const calm = ctx.reducedMotion;

  /** Metres of free ground round (x, z): to the fence, the roads, the rim and the finds. */
  const room = (x: number, z: number): number => {
    let free = Math.min(fence.gap(x, z), site.roadGap(x, z, ROAD_AWAY + WANDER + 8) - ROAD_AWAY, world.radius - 10 - Math.hypot(x - cx, z - cz));
    for (const spot of avoid) free = Math.min(free, Math.hypot(x - spot.x, z - spot.z) - 16);
    return free;
  };
  const patches: { x: number; z: number; reach: number }[] = [];
  for (let n = 0; n < DEVILS; n++) {
    let best: { x: number; z: number; free: number } | null = null;
    for (let dz = -world.radius; dz <= world.radius; dz += 6) {
      for (let dx = -world.radius; dx <= world.radius; dx += 6) {
        const x = cx + dx;
        const z = cz + dz;
        if (patches.some((other) => Math.hypot(x - other.x, z - other.z) < APART)) continue;
        const free = Math.min(room(x, z), WANDER + 4);
        if (free >= ROOM && (!best || free > best.free)) best = { x, z, free };
      }
    }
    if (!best) break;
    patches.push({ x: best.x, z: best.z, reach: Math.min(WANDER, best.free - 4) });
  }
  // The big one stands where it is seen from everywhere: on the patch nearest the middle.
  let middle = 0;
  for (let n = 1; n < patches.length; n++) {
    if (Math.hypot(patches[n].x - cx, patches[n].z - cz) < Math.hypot(patches[middle].x - cx, patches[middle].z - cz)) middle = n;
  }
  const twisters: Twister[] = patches.map((patch, n) => {
    const big = n === middle;
    const kind = big ? BIG : SMALL;
    return {
      index: n,
      big,
      x: patch.x,
      z: patch.z,
      reach: patch.reach,
      phase: n * 2.4 + 0.7,
      turn: (n % 2 === 0 ? 1 : -1) * (0.15 + 0.03 * n),
      dir: n % 2 === 0 ? 1 : -1,
      pace: calm ? CALM : 1,
      height: kind.height,
      foot: kind.foot,
      top: kind.top,
      skirt: kind.skirt,
      sway: kind.sway * (calm ? 0.5 : 1),
      spin: kind.spin,
      core: kind.core,
      pull: kind.pull,
      lift: kind.lift,
      ride: kind.ride,
      rate: kind.rate,
      fling: kind.fling,
      px: patch.x,
      pz: patch.z,
      ground: terrain.heightAt(patch.x, patch.z),
      vx: 0,
      vz: 0,
      clock: 0,
      spun: 0,
    };
  });

  const spot = { x: 0, z: 0 };
  /** Move it on by `step` seconds of its own clock (see `wanderAt`). `dt` is real time. */
  const wander = (tw: Twister, step: number, dt: number): void => {
    tw.clock += step;
    tw.spun = (tw.spun + tw.spin * step) % (Math.PI * 2);
    wanderAt(tw, tw.clock, spot);
    const nx = spot.x;
    const nz = spot.z;
    if (dt > 0) {
      // Smoothed: the top of the funnel leans back from this, and must not twitch.
      const ease = 1 - Math.exp(-3 * dt);
      tw.vx += (THREE.MathUtils.clamp((nx - tw.px) / dt, -6, 6) - tw.vx) * ease;
      tw.vz += (THREE.MathUtils.clamp((nz - tw.pz) / dt, -6, 6) - tw.vz) * ease;
    }
    tw.px = nx;
    tw.pz = nz;
    tw.ground = terrain.heightAt(nx, nz);
  };
  for (const tw of twisters) wander(tw, 0, 0);

  // Its own group, so checks can find the weather in the scene ('mars-weather', userData.weather).
  const group = new THREE.Group();
  group.name = 'mars-weather';
  parent.add(group);
  const look = createTwisterLook(ctx, twisters, group);
  const force = createTwisterForce(ctx, twisters, fence, avoid, (x, z) => site.roadGap(x, z, 30));
  look.applyDetail(ctx.quality.settings.detail);
  // Posed before the first frame: what is drawn then is what will be drawn from then on.
  look.update(0, -1);

  /*
   * The force belongs in the fixed step, and the dressing (dressing.ts) forwards its own to
   * `fixedUpdate`. Until something has called it, the same steps are taken from `update`: one
   * per fixed step of time gone by, at the physics' own step and with its cap, exactly as the
   * game loop would have. The first call of `fixedUpdate` switches this off for good.
   */
  const fixed = CONFIG.physics.fixedDt;
  let hosted = false;
  let backlog = 0;
  /** Disposed: a call that still arrives does nothing. */
  let gone = false;
  const catchUp = (dt: number): void => {
    backlog += dt;
    let steps = 0;
    while (backlog >= fixed && steps < CONFIG.physics.maxSubSteps) {
      force.step(fixed);
      backlog -= fixed;
      steps++;
    }
    if (backlog >= fixed) backlog = 0;
  };

  /** How far the devils turn the wind up right now, 0 … 1. */
  const voice = (): number => {
    if (force.mode === 'held') return 1;
    const rover = ctx.rover;
    let near = 0;
    if (rover) {
      const p = rover.position;
      for (let k = 0; k < twisters.length; k++) {
        const tw = twisters[k];
        const far = tw.pull * HEAR_FROM;
        const share = 1 - Math.hypot(p.x - tw.px, p.z - tw.pz) / far;
        if (share > near) near = share;
      }
    }
    // A devil that is merely near is heard by where the rover is, and a rover carried round
    // the world (src/contract/edge.ts) is somewhere else in one step: that part dies away as
    // the rover drives out over the horizon, and is silent on both sides of where it is
    // carried. The tug and a throw go with the rover and are left as they are.
    const level = Math.max(near * NEAR_LEVEL * (1 - edge.weight), force.tug);
    return force.mode === 'thrown' ? Math.max(level, THROWN_LEVEL) : level;
  };

  const api: Weather = {
    devils: twisters,
    get active() {
      return twisters.length;
    },
    force,
    look,
    get hosted() {
      return hosted;
    },
    applyDetail(detail) {
      look.applyDetail(detail);
    },
    fixedUpdate(dt) {
      if (gone) return;
      hosted = true;
      force.step(dt);
    },
    update(dt) {
      if (gone) return;
      for (let k = 0; k < twisters.length; k++) wander(twisters[k], dt * twisters[k].pace, dt);
      if (!hosted) catchUp(dt);
      look.update(dt, force.mode === 'held' ? force.holder : -1);
      const level = voice();
      // Fed every frame it should sound; left alone, the bed's wind falls back by itself.
      // Its tone follows its level by default: no options, so nothing is allocated per frame.
      if (level > 0.01) ctx.audio?.loop('wind', level);
    },
    dispose() {
      gone = true;
      force.dispose();
      look.dispose();
      group.removeFromParent();
      twisters.length = 0;
    },
  };
  group.userData.weather = api;
  return api;
}
