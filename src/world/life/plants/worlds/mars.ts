/**
 * Mars's plants: bottle trees and rust thorns.
 *
 * Bottle trees are the landmarks: fat banded trunks the colour of the darker rock, with a
 * tuft of dry green on top, in loose groves on level ground. They are solid, so they keep as
 * far back from the roads as Mars's boulders do, and stay out of the dust devils' patches.
 * Rust thorns are the ground cover: low thorn bushes that snap when driven through, in drifts
 * between the groves and right up to the verges.
 */
import { bottle, coral } from '../archetypes';
import type { PlantSpecies } from '../species';

/** Metres a trunk keeps from a road's edge and from every place: the berth Mars's boulders keep. */
const TRUNK_BERTH = 7;

const BOTTLE_TREE: PlantSpecies = {
  id: 'bottle-tree',
  name: 'Bottle trees',
  shape: bottle({
    height: 3.6,
    body: { base: 0.55, belly: 0.95, neck: 0.28, bellyAt: 0.34, color: '#7a2a20', color2: '#a8452f', sides: 8 },
    tuft: { kind: 'leaves', count: 9, length: 1.3, width: 0.42, color: '#6f7d34', tip: '#c3cc62' },
  }),
  size: [0.7, 1.4],
  where: { density: 1.15, clumps: { size: 36, cover: 0.52 }, slope: [0, 0.35], margin: TRUNK_BERTH },
  touch: 'solid',
};

const RUST_THORN: PlantSpecies = {
  id: 'rust-thorn',
  name: 'Rust thorns',
  shape: coral({
    height: 0.95,
    stem: { radius: 0.06, color: '#4a2019', tip: '#8a4630', sides: 3 },
    branch: { levels: 2, per: 3, spread: 0.95, shrink: 0.72, lift: 0.15 },
    tips: { kind: 'thorn', size: 0.22, color: '#f0b56a' },
    thorns: { count: 10, length: 0.16, color: '#f0b56a' },
  }),
  size: [0.7, 1.6],
  where: { density: 4, clumps: { size: 26, cover: 0.5 } },
  touch: 'snap',
};

/** The species as they are without Mars's weather (the plant lab's orchard, the catalogue). */
export const MARS_PLANTS: readonly PlantSpecies[] = [BOTTLE_TREE, RUST_THORN];

/**
 * The species as Mars's pack plants them. `bare` are discs no trunk may stand on (where the
 * dust devils wander: the weather finds those patches when the world is built, so they are
 * handed in). The thorns grow there too: they snap, and stop nobody.
 */
export function marsPlants(bare: readonly { center: readonly [number, number]; radius: number }[] = []): readonly PlantSpecies[] {
  if (bare.length === 0) return MARS_PLANTS;
  const open = (x: number, z: number): boolean => {
    for (let i = 0; i < bare.length; i++) {
      const dx = x - bare[i].center[0];
      const dz = z - bare[i].center[1];
      if (dx * dx + dz * dz < bare[i].radius * bare[i].radius) return false;
    }
    return true;
  };
  return [{ ...BOTTLE_TREE, where: { ...BOTTLE_TREE.where, density: BOTTLE_TREE.where?.density ?? 1, only: open } }, RUST_THORN];
}
