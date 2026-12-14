/**
 * The moon's plants: Moonshrooms (small ones in crater shade, and groves of tall elders out
 * in the far land) and glass lilies in the empty stretches between the places.
 *
 * Where each stands is chosen for a world that was finished before anything grew on it:
 *  - The elders are the moon's trees: six metres tall, solid, and seen from across the map.
 *    They keep to the outer land, beyond the five inner places, so the view from the landing
 *    pad to each of those stays as it was and the elders read as a far skyline; and they
 *    stand well clear of every disc, sign, lamp and boulder. (How far they keep from the
 *    roads is the pack's rule, MOON_TRUNK_ROAD_BERTH: it takes the world's fence to measure.)
 *  - The small moonshrooms grow only in and round the bowls of the craters.
 *  - The lilies leave a skirt of open ground round the landing pad's disc.
 */
import { cap, crystal } from '../archetypes';
import type { PlantSpecies } from '../species';

/** Metres from the moon's centre (the landing pad) at which the elders begin: past the far edges of the inner places' approach. */
const ELDERS_FROM = 100;
/** And the lilies: the landing pad's disc is 24 m, and the scatter keeps 20 m round the spawn bare. */
const LILIES_FROM = 42;
/** The moon's drivable radius: nothing grows beyond it anyway. */
const RIM = 252;
/**
 * Metres an elder's trunk keeps from the painted edge of any road. A boulder keeps seven for
 * the same reason: a line driven wide must not end in something solid; an elder's cap reaches
 * two metres further than its trunk.
 */
export const MOON_TRUNK_ROAD_BERTH = 9;

export const MOON_PLANTS: readonly PlantSpecies[] = [
  {
    id: 'moonshroom-elder',
    name: 'Moonshrooms',
    shape: cap({
      height: 4.6,
      stalk: { radius: 0.3, top: 0.2, color: '#cfc8e8', bend: 0.3 },
      cap: { radius: 1.7, height: 1.2, shape: 'dome', color: '#b9a8ee', color2: '#f0eaff', under: '#8ff0e0', glow: 1.5, spots: { count: 6, size: 0.2, color: '#f4f0ff', glow: 1.2 } },
      cluster: 1,
    }),
    size: [0.7, 1.3],
    where: { density: 0.7, clumps: { size: 44, cover: 0.45 }, ring: [ELDERS_FROM, RIM], margin: 4 },
    touch: 'solid',
  },
  {
    id: 'moonshroom',
    name: 'Moonshrooms',
    shape: cap({
      height: 0.9,
      stalk: { radius: 0.09, top: 0.06, color: '#d8d2f0', bend: 0.06 },
      cap: { radius: 0.42, height: 0.3, shape: 'dome', color: '#cdbff5', color2: '#f6f2ff', under: '#8ff0e0', glow: 1.5 },
      cluster: 2,
    }),
    size: [0.6, 1.5],
    // In and round the bowls of the craters (1 is a crater's lip).
    where: { density: 7, craters: [0, 1.7] },
    touch: 'snap',
  },
  {
    id: 'glass-lily',
    name: 'Glass lilies',
    shape: crystal({
      stem: { height: 0.36, radius: 0.035, color: '#8f9fd0' },
      petals: { count: 6, length: 0.75, width: 0.16, open: 0.75, color: '#7fd8f5', tip: '#f2fcff', style: 'blade', rows: 2, glow: 0.25 },
      core: { radius: 0.09, color: '#c9a8ff', glow: 1.5 },
    }),
    size: [0.7, 1.5],
    where: { density: 4.5, clumps: { size: 30, cover: 0.55 }, ring: [LILIES_FROM, RIM] },
    touch: 'bend',
    finish: { roughness: 0.25, metalness: 0.2 },
  },
];
