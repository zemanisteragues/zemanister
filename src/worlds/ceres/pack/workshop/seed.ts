/**
 * The seed dial's two specimens: a rock and this world's own plant, each grown from one
 * number by the function that grows every one of them.
 *
 * The rock is the kit's (`makeRock`: the seed picks one of its shapes, which are cached, so
 * nothing is built twice and nothing of it is ever disposed here). The plant is the first of
 * this world's species, grown by `shapeGeometry` (src/world/life/plants/archetypes.ts) with
 * the dial's seed in place of the species' own: a new small geometry a turn, the old one
 * disposed. Each use of the dial adds one to the seed (0 … SEED.most, then 0) and the two
 * grow again from nothing.
 *
 * RULES IT KEEPS. Not built with the place: the warm-up makes the two for seed 0 and they
 * grow onto the plinth as the visitor drives in (at once with reduced motion). They draw with
 * the kit's SHARED paint, not the workshop's own, and hang in the prop set of the things that
 * are there to be looked at: so the wireframe shows their triangles, and what the card counts
 * can be counted on them. What the card says is counted from what was built.
 */
import * as THREE from 'three';
import type { GameContext } from '../../../../types';
import { FULL, shapeGeometry } from '../../../../world/life/plants/archetypes';
import { CERES_PLANTS } from '../../../../world/life/plants/worlds/ceres';
import { ROCK_VARIANTS, makeRock, painted, rockTones, type PropSet } from '../../../../world/props';
import { SEED } from './plan';
import type { SeedFacts } from './words';

const WORLD = 'ceres';

export interface Seed {
  readonly built: boolean;
  /** What was grown last; null before anything was. */
  readonly facts: Readonly<SeedFacts> | null;
  /** Grow the two for the seed as it stands (0 to begin with). */
  build(): void;
  /** Add `steps` to the seed and grow the two again. Returns the seed. */
  turn(steps?: number): number;
  /** Every frame: the two grow. */
  update(dt: number): void;
  dispose(): void;
}

/** `shown`: the prop set of the things that go to lines with the world. `rock`, `plant`: where each stands, on the plinth's top. */
export function createSeed(ctx: GameContext, shown: PropSet, rock: THREE.Vector3, plant: THREE.Vector3, yaw: number): Seed {
  const still = ctx.reducedMotion;
  let value = 0;
  let rockMesh: THREE.Mesh | null = null;
  let plantMesh: THREE.Mesh | null = null;
  let plantGeometry: THREE.BufferGeometry | null = null;
  let facts: SeedFacts | null = null;
  /** 0 nothing … 1 grown. */
  let grown = 1;

  const size = (): void => {
    const k = grown * grown * (3 - 2 * grown);
    rockMesh?.scale.setScalar(Math.max(1e-4, SEED.rock * k));
    plantMesh?.scale.setScalar(Math.max(1e-4, k));
  };

  /** The two for `value`, in place of what stood there. */
  function grow(): void {
    // The kit's own rock: only its geometry is taken, which the kit keeps.
    const made = makeRock({ seed: value, size: SEED.rock, tones: rockTones(WORLD) });
    const rockGeometry = (made.children[0] as THREE.Mesh).geometry;
    if (!rockMesh) {
      rockMesh = painted(rockGeometry);
      rockMesh.name = 'ceres-workshop-seed-rock';
      rockMesh.position.copy(rock);
      rockMesh.rotation.y = yaw;
      shown.add(rockMesh);
    } else {
      rockMesh.geometry = rockGeometry;
    }
    const species = CERES_PLANTS[0];
    let triangles = 0;
    if (species) {
      const next = shapeGeometry(species.shape, FULL, value);
      if (!plantMesh) {
        plantMesh = painted(next);
        plantMesh.name = 'ceres-workshop-seed-plant';
        plantMesh.position.copy(plant);
        plantMesh.rotation.y = yaw;
        shown.add(plantMesh);
      } else {
        plantMesh.geometry = next;
      }
      plantGeometry?.dispose();
      plantGeometry = next;
      const index = next.getIndex();
      triangles = (index ? index.count : next.getAttribute('position').count) / 3;
    }
    const corners = rockGeometry.getIndex();
    facts = {
      seed: value,
      rock: (((value % ROCK_VARIANTS) + ROCK_VARIANTS) % ROCK_VARIANTS) + 1,
      rockFaces: (corners ? corners.count : rockGeometry.getAttribute('position').count) / 3,
      plantTriangles: triangles,
    };
    grown = still ? 1 : 0;
    size();
  }

  return {
    get built() {
      return rockMesh !== null;
    },
    get facts() {
      return facts;
    },
    build() {
      if (!rockMesh) grow();
    },
    turn(steps = 1) {
      const span = SEED.most + 1;
      value = (((value + Math.round(steps)) % span) + span) % span;
      grow();
      return value;
    },
    update(dt) {
      if (grown >= 1) return;
      grown = Math.min(1, grown + dt / SEED.grow);
      size();
    },
    dispose() {
      rockMesh?.removeFromParent();
      plantMesh?.removeFromParent();
      plantGeometry?.dispose();
      rockMesh = plantMesh = null;
      plantGeometry = null;
    },
  };
}
