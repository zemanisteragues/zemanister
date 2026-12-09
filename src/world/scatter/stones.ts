/**
 * Rocks big enough to hit: kit boulders and boulder piles, each with the kit's own hull
 * collider, drawn through the sector batches. Shared by the open-ground rocks and by the
 * discoveries that are made of boulders.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { addStaticColliders, makeBoulders, makeRock } from '../props';
import type { GameContext } from '../../types';
import type { Sectors } from './sectors';
import { TAU, groundQuaternion, meshesOf, range, type Random, type Site } from './shared';

/** Kit rock shapes used for boulders, and kit boulder-pile variants. */
const ROCK_SHAPES = [0, 5, 9] as const;
const PILE_SHAPES = [1, 8] as const;
/** A pile at size 1 reaches about this far from its centre. */
export const PILE_REACH = 3.1;

export interface Stones {
  readonly shapes: number;
  readonly pileShapes: number;
  /** A boulder of about `size` metres radius, sunk a little and tilted, with its collider. */
  boulder(x: number, z: number, size: number, shape: number, rand: Random, squash?: number): void;
  pile(x: number, z: number, size: number, shape: number, rand: Random): void;
  /** Every boulder and pile put down so far. */
  readonly placed: readonly { x: number; z: number; size: number; pile: boolean }[];
  dispose(): void;
}

export interface StoneOptions {
  /** Multiplies the kit's rock colours (moon grey): the hue of another world's rock. */
  tint?: string;
  /**
   * Leave out any stone that would stand on ground this site keeps bare (`site.clearGap`). It
   * is still drawn from `rand` like the others: a rock field is one seeded stream, and a stone
   * refused outright would move every stone after it.
   */
  site?: Site;
}

export function createStones(ctx: GameContext, sectors: Sectors, opts: StoneOptions = {}): Stones {
  const colliders: RAPIER.Collider[] = [];
  const terrain = ctx.terrain;
  const tint = opts.tint ? new THREE.Color(opts.tint) : undefined;
  const quaternion = new THREE.Quaternion();
  const tilt = new THREE.Quaternion();
  const euler = new THREE.Euler();

  const placed: { x: number; z: number; size: number; pile: boolean }[] = [];
  const bare = (x: number, z: number, reach: number): boolean => opts.site !== undefined && opts.site.clearGap(x, z) < reach;

  return {
    shapes: ROCK_SHAPES.length,
    pileShapes: PILE_SHAPES.length,
    placed,
    boulder(x, z, size, shape, rand, squash = 1) {
      const heading = rand() * TAU;
      const tiltX = range(rand, -0.14, 0.14);
      const tiltZ = range(rand, -0.14, 0.14);
      // Sunk a little: a boulder that has sat here for an age, not one put down yesterday.
      const sunk = size * range(rand, 0.06, 0.16);
      const gain = range(rand, 0.9, 1.06);
      if (bare(x, z, size)) return;
      const rock = makeRock({ size, seed: ROCK_SHAPES[shape % ROCK_SHAPES.length] });
      groundQuaternion(terrain, x, z, heading, quaternion, 0.7);
      tilt.setFromEuler(euler.set(tiltX, 0, tiltZ));
      rock.quaternion.copy(quaternion).multiply(tilt);
      rock.scale.set(1, squash, 1);
      rock.position.set(x, terrain.heightAt(x, z) - sunk, z);
      colliders.push(...addStaticColliders(ctx, rock));
      sectors
        .solid(x, z)
        .add(meshesOf(rock)[0].geometry, null, { p: [rock.position.x, rock.position.y, rock.position.z], q: rock.quaternion, s: [size, size * squash, size] }, gain, true, tint);
      placed.push({ x, z, size, pile: false });
    },
    pile(x, z, size, shape, rand) {
      const heading = rand() * TAU;
      const gain = range(rand, 0.92, 1.05);
      if (bare(x, z, PILE_REACH * size)) return;
      const group = makeBoulders({ seed: PILE_SHAPES[shape % PILE_SHAPES.length], size });
      groundQuaternion(terrain, x, z, heading, group.quaternion);
      group.position.set(x, terrain.heightAt(x, z) - 0.1 * size, z);
      colliders.push(...addStaticColliders(ctx, group));
      sectors
        .solid(x, z)
        .add(meshesOf(group)[0].geometry, null, { p: [group.position.x, group.position.y, group.position.z], q: group.quaternion, s: size }, gain, true, tint);
      placed.push({ x, z, size, pile: true });
    },
    dispose() {
      for (const collider of colliders) ctx.physics.removeStatic(collider);
      colliders.length = 0;
      placed.length = 0;
    },
  };
}
