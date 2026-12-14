/**
 * What a meteor's landing does to things (see ./index.ts for what a shower is): one push on
 * the rover, a shove for whatever lies loose round the landing, the furniture that goes over,
 * and the camera's shake.
 *
 * THE RULE: THE PICTURE SAYS WHEN. A landing throws a ring of dust that runs out along the
 * ground at METEORS.shock m/s (look.ts draws it). A thing `d` metres off is reached `d / shock`
 * seconds after the landing, and that is when the rover is thrown, the camera shakes and a lamp
 * post goes over: nothing is felt before the ring is seen to arrive.
 *
 * THE ROVER. ONE `RoverPush`, world-tagged, felt in full on the wheels, with a lever that
 * turns the nose a little away. For every blast that is live it gives what ./plan.ts's `blow`
 * says for where the rover is: outward from the landing and upward for the blast's length, and
 * the tremor of a big one as the greater of the two upward figures. 37.5 m/s² in all at the
 * hardest, under the 40 the rover takes, so the law is never clipped. It is added on the first
 * fixed step, NOT in the factory: the Moon's pack is built before the rover (main.ts), and a
 * factory that read `ctx.rover` would throw there and be skipped. It never touches the rover's
 * body: a held or stowed rover feels nothing, by the rover's own rule.
 *
 * LOOSE THINGS are thrown at the landing itself, and BEFORE the ground is dug: `terrain.dig`
 * puts back to sleep whatever was asleep when it was called, so what is to fly must be awake by
 * then. One `intersectionsWithShape` a landing; bodies are noted while the physics is asked
 * and shoved afterwards (it cannot be changed from inside its own query).
 *
 * FURNITURE within BLAST.furniture of a big landing goes over as the ring reaches it, struck
 * outward at the highest speed any kind stands (`quiet`: not the visitor's doing, so nothing
 * counts it, shakes or sounds twice). The ground a bowl changes ends 2 m short of all of it
 * (FRESH.berth; ./sites.ts), so what goes over stands from some 8 m off the landing to 16 m:
 * beside a road that is two or three lamp posts (the Moon's stand 10.5 m apart). Each lies as
 * the world draws a rammed one, its fallen part a mesh of its own until it is put back, so a
 * landing sends over the nearest BLAST.toppled of them and no more: what a shower costs to
 * draw stays inside what the Moon's busiest view has to spare.
 *
 * Nothing here allocates per step but the hit of a piece of furniture that goes over (a few a
 * shower, and whoever topples it may keep it).
 *
 * DEBUG: through ./index.ts (`debug.last`: the acceleration the rover was given, the shake
 * asked for, the bodies thrown, the furniture sent over; `debug.kick` is the law itself).
 *
 * Reckoned, not driven: nobody has been thrown by one.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import type { ShowerDef } from '../../contract/meteors';
import type { GameContext, RoverPush, RoverSystem } from '../../types';
import type { Furniture } from '../scatter/furniture';
import { BLAST, METEORS, blow, shakeAt } from './plan';

/** Blasts that can be live at once: landings are 2.2 s apart and the longest lasts a second and a half. */
const LIVE = 4;
/** A thing closer to the landing than this has no way outward of its own: it is thrown the way it was going, or east. */
const POINT = 0.5;

interface Blast {
  on: boolean;
  big: boolean;
  /** The rover was inside the lip when it landed. */
  direct: boolean;
  x: number;
  y: number;
  z: number;
  /** Seconds since it landed. */
  clock: number;
  /** Its ring has reached the rover; it has passed the last of the furniture, or sent over all it may. */
  reached: boolean;
  swept: boolean;
  /** Pieces of furniture it has sent over. */
  toppled: number;
}

/** What the last landing did, for the debug: the peak of what the rover was given (m/s²), the shake asked for, what was thrown and sent over. */
export interface BlastFelt {
  out: number;
  up: number;
  shake: number;
  bodies: number;
  broken: number;
}

export interface MeteorForce {
  /**
   * A rock has landed at (x, y, z): its blast is live from now, and what lies loose round it is
   * thrown at once. Call it BEFORE the ground is dug. `direct`: the rover is inside the lip.
   */
  blast(x: number, y: number, z: number, big: boolean, direct: boolean, rover: RoverSystem): void;
  /** One fixed step: the push is added if it was not yet, the blasts' clocks run, and whatever a ring has reached is shaken or sent over. */
  step(dt: number, rover: RoverSystem): void;
  /** What the last landing did. One live object. */
  readonly felt: Readonly<BlastFelt>;
  /** Every blast dropped at once: nothing more is pushed, shaken or sent over. */
  clear(): void;
  dispose(): void;
}

export interface ForceDeps {
  /** What breaks when rammed on this world's open ground (the scatter's, the dressing's): read when a ring passes. */
  readonly furniture: readonly Furniture[];
  /** A ring has reached the rover, `distance` metres from its landing. */
  reached?(distance: number, big: boolean, direct: boolean): void;
}

export function createMeteorForce(ctx: GameContext, def: Readonly<ShowerDef>, deps: ForceDeps): MeteorForce {
  const { world, rapier } = ctx.physics;
  const calm = ctx.reducedMotion;
  const blasts: Blast[] = Array.from({ length: LIVE }, () => ({ on: false, big: false, direct: false, x: 0, y: 0, z: 0, clock: 0, reached: false, swept: false, toppled: 0 }));
  const felt: BlastFelt = { out: 0, up: 0, shake: 0, bodies: 0, broken: 0 };
  let live = 0;
  const given = { out: 0, up: 0 };

  const push: RoverPush = {
    world: def.world,
    grounded: BLAST.grounded,
    lever: BLAST.lever,
    sample(position, velocity, out) {
      if (live === 0) return;
      let up = 0;
      for (let i = 0; i < LIVE; i++) {
        const blast = blasts[i];
        if (!blast.on) continue;
        const dx = position.x - blast.x;
        const dz = position.z - blast.z;
        const d = Math.hypot(dx, dz);
        blow(d, blast.big, blast.clock - d / METEORS.shock, calm, blast.direct, given);
        if (given.out > 0) {
          if (d > POINT) {
            out.x += (dx / d) * given.out;
            out.z += (dz / d) * given.out;
          } else {
            // On the very spot: the way it was going, or east.
            const speed = Math.hypot(velocity.x, velocity.z);
            out.x += speed > POINT ? (velocity.x / speed) * given.out : given.out;
            out.z += speed > POINT ? (velocity.z / speed) * given.out : 0;
          }
          if (given.out > felt.out) felt.out = given.out;
        }
        if (given.up > up) up = given.up;
      }
      // The greater of the upward figures, never their sum.
      out.y += up;
      if (up > felt.up) felt.up = up;
    },
  };
  /** Added on the first step: the rover may be made after this world is built. */
  let handle: { remove(): void } | null = null;

  /* --------------------------------------------------------- loose things */

  const balls = { big: new rapier.Ball(BLAST.big.loose), small: new rapier.Ball(BLAST.small.loose) };
  const upright = { x: 0, y: 0, z: 0, w: 1 };
  const centre = { x: 0, y: 0, z: 0 };
  const shove = { x: 0, y: 0, z: 0 };
  const loose = rapier.QueryFilterFlags.EXCLUDE_FIXED | rapier.QueryFilterFlags.EXCLUDE_KINEMATIC | rapier.QueryFilterFlags.EXCLUDE_SENSORS;
  /** What the look found. The physics cannot be changed from inside its own query: the shoving comes after. */
  const found: (RAPIER.RigidBody | null)[] = new Array<RAPIER.RigidBody | null>(BLAST.bodies).fill(null);
  let foundCount = 0;
  const note = (collider: RAPIER.Collider): boolean => {
    const body = collider.parent();
    if (!body || !body.isDynamic()) return true;
    // A thing of several colliders is one thing.
    for (let i = 0; i < foundCount; i++) if (found[i] === body) return true;
    found[foundCount++] = body;
    return foundCount < BLAST.bodies;
  };

  /** Throw what lies loose round a landing: outward, and up at a share of that. Returns how many were thrown. */
  const scatter = (blast: Blast, rover: RoverSystem): number => {
    const law = blast.big ? BLAST.big : BLAST.small;
    centre.x = blast.x;
    centre.y = blast.y;
    centre.z = blast.z;
    foundCount = 0;
    world.intersectionsWithShape(centre, upright, blast.big ? balls.big : balls.small, note, loose, undefined, undefined, rover.body);
    let thrown = 0;
    for (let i = 0; i < foundCount; i++) {
      const body = found[i] as RAPIER.RigidBody;
      found[i] = null;
      const mass = body.mass();
      if (!(mass > 0) || mass > BLAST.mass) continue;
      const at = body.translation();
      const dx = at.x - blast.x;
      const dz = at.z - blast.z;
      const d = Math.hypot(dx, dz);
      if (d >= law.loose) continue;
      const speed = law.looseSpeed * (1 - d / law.loose) * mass;
      shove.x = d > POINT ? (dx / d) * speed : speed;
      shove.y = speed * BLAST.lift;
      shove.z = d > POINT ? (dz / d) * speed : 0;
      // Woken with it: whatever is to fly must be awake before the ground is dug.
      body.applyImpulse(shove, true);
      thrown++;
    }
    return thrown;
  };

  /* ------------------------------------------------------------ furniture */

  /** Send over the pieces within reach of a big landing that its ring has come to: the first BLAST.toppled it reaches, no more. */
  const topple = (blast: Blast): void => {
    const ring = blast.clock * METEORS.shock;
    const furniture = deps.furniture;
    for (let i = 0; i < furniture.length; i++) {
      // It has sent over all it may: what stands further off stays standing.
      if (blast.toppled >= BLAST.toppled) {
        blast.swept = true;
        return;
      }
      const item = furniture[i];
      if (item.handle.broken) continue;
      const dx = item.x - blast.x;
      const dz = item.z - blast.z;
      const d = Math.hypot(dx, dz);
      if (d > BLAST.furniture || d > ring) continue;
      const ux = d > POINT ? dx / d : 1;
      const uz = d > POINT ? dz / d : 0;
      // Struck low, from the landing. Quietly: it is not the visitor's doing. (A fresh hit each: whoever topples it may keep it.)
      item.handle.break({ point: { x: item.x, y: item.y + 0.4, z: item.z }, velocity: { x: ux * BLAST.strike, y: 0, z: uz * BLAST.strike }, speed: BLAST.strike }, { quiet: true });
      if (item.handle.broken) {
        felt.broken++;
        blast.toppled++;
      }
    }
    if (ring > BLAST.furniture) blast.swept = true;
  };

  return {
    felt,

    blast(x, y, z, big, direct, rover) {
      // The slot that is free, or the oldest.
      let slot = blasts[0];
      for (let i = 0; i < LIVE; i++) {
        if (!blasts[i].on) {
          slot = blasts[i];
          break;
        }
        if (blasts[i].clock > slot.clock) slot = blasts[i];
      }
      if (!slot.on) live++;
      slot.on = true;
      slot.big = big;
      slot.direct = direct;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      slot.clock = 0;
      slot.reached = false;
      // Only a big one sends furniture over.
      slot.swept = !big;
      slot.toppled = 0;
      felt.out = 0;
      felt.up = 0;
      felt.shake = 0;
      felt.broken = 0;
      felt.bodies = scatter(slot, rover);
    },

    step(dt, rover) {
      if (!handle) handle = rover.addPush(push);
      if (live === 0) return;
      const p = rover.position;
      for (let i = 0; i < LIVE; i++) {
        const blast = blasts[i];
        if (!blast.on) continue;
        blast.clock += dt;
        if (!blast.swept) topple(blast);
        if (!blast.reached) {
          const d = Math.hypot(p.x - blast.x, p.z - blast.z);
          if (blast.clock >= d / METEORS.shock) {
            blast.reached = true;
            const shake = shakeAt(d, blast.big);
            felt.shake = shake;
            // The rig refuses it with reduced motion.
            if (shake > 0) ctx.cameraRig?.shake(shake);
            deps.reached?.(d, blast.big, blast.direct);
          }
        }
        // Over once its ring has run its length and the last blow has been given.
        const law = blast.big ? BLAST.big : BLAST.small;
        if (blast.clock > (blast.big ? METEORS.shockReach : law.shakeReach) / METEORS.shock + law.seconds) {
          blast.on = false;
          live--;
        }
      }
    },

    clear() {
      for (let i = 0; i < LIVE; i++) blasts[i].on = false;
      live = 0;
    },

    dispose() {
      handle?.remove();
      handle = null;
      for (let i = 0; i < LIVE; i++) blasts[i].on = false;
      live = 0;
    },
  };
}
