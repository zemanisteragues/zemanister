/**
 * Earth's plants: the familiar ones. Palms along the beach (and a few stood by hand down the
 * walk from the port to the sand), round oaks and pines inland, bushes at the wood's edge,
 * flowers and tufts of grass everywhere, marram on the upper beach.
 *
 * WHERE THE WOODS BEGIN. The middle of the island is the sheep's pasture (see the Earth
 * pack's layout): nothing solid and nothing that snaps grows within it, so a flock that bolts
 * can be fetched at speed. Flowers and grass, which only bend, grow there as everywhere.
 */
import { MEADOW, WOODS_FROM, at } from '../../../../worlds/earth/pack/layout';
import { conifer, crystal, fern, mound, reeds, tiered } from '../archetypes';
import type { PlantSpecies, PlantSpot } from '../species';

/** Outside the pasture: where trees and bushes may stand. */
const inTheWoods = (x: number, z: number): boolean => Math.hypot(x - MEADOW.x, z - MEADOW.z) > WOODS_FROM;

/** Palms stood by hand: an avenue down the walk to the beach, and one at each end of the bathers' sand. */
const PALM_SPOTS: readonly PlantSpot[] = [
  ...[103.5, 111, 118.5].flatMap((south, i) => [
    { x: at(-5.6, south)[0], z: at(-5.6, south)[1], size: 0.95 + i * 0.08 },
    { x: at(5.6, south)[0], z: at(5.6, south)[1], size: 1.05 - i * 0.05 },
  ]),
  { x: at(-18.5, 124.5)[0], z: at(-18.5, 124.5)[1], size: 1.2 },
  { x: at(19, 124)[0], z: at(19, 124)[1], size: 1.1 },
];

export const EARTH_PLANTS: readonly PlantSpecies[] = [
  {
    id: 'palm',
    name: 'Palms',
    shape: fern({
      stem: { height: 5.4, radius: 0.24, top: 0.15, color: '#a47a52', bend: 0.9 },
      fronds: { count: 8, length: 2.7, width: 0.72, rise: 0.9, droop: 1.3, color: '#2f8a45', tip: '#86c95c', rows: 2 },
      heart: { radius: 0.3, color: '#6b4a2c' },
    }),
    size: [0.8, 1.25],
    // In stands along the beach, with open sand between them.
    where: { density: 0.8, clumps: { size: 26, cover: 0.6 }, surfaces: ['sand'], margin: 1.5 },
    spots: PALM_SPOTS,
    touch: 'solid',
  },
  {
    id: 'oak',
    name: 'Oaks',
    shape: tiered({
      height: 6.2,
      trunk: { radius: 0.36, color: '#6b4a34', bend: 0.25 },
      canopy: { tiers: 3, radius: 2.6, taper: 0.62, start: 0.38, shape: 'round', color: '#3f8a3a', color2: '#86c25a' },
    }),
    size: [0.75, 1.3],
    where: { density: 1.0, clumps: { size: 34, cover: 0.55 }, slope: [0, 0.3], only: inTheWoods },
    touch: 'solid',
  },
  {
    id: 'pine',
    name: 'Pines',
    shape: conifer({
      height: 7,
      trunk: { radius: 0.24, color: '#5a4030' },
      tiers: { count: 4, radius: 1.9, taper: 0.3, droop: 0.5, color: '#27633f', color2: '#3f8a58' },
    }),
    size: [0.7, 1.3],
    // On the hill and the rougher ground.
    where: { density: 0.9, clumps: { size: 28, cover: 0.5 }, slope: [0.02, 0.6], only: inTheWoods },
    touch: 'solid',
  },
  {
    id: 'bush',
    name: 'Bushes',
    shape: mound({
      lumps: { count: 4, radius: 0.55, height: 0.62, color: '#3a7a36', color2: '#78b658' },
      spread: 0.7,
      sprigs: { count: 4, height: 0.24, color: '#ff8a5c' },
    }),
    size: [0.8, 1.5],
    where: { density: 1.3, clumps: { size: 20, cover: 0.5 }, slope: [0, 0.45], surfaces: ['regolith'], only: inTheWoods },
    touch: 'snap',
    burst: '#5a9a48',
  },
  {
    id: 'flower',
    name: 'Flowers',
    shape: crystal({
      stem: { height: 0.36, radius: 0.025, color: '#3f8a3c' },
      petals: { count: 6, length: 0.2, width: 0.13, open: 1.25, color: '#ffffff', tip: '#fff6d8', style: 'blade' },
      core: { radius: 0.06, color: '#ffd166', glow: 0.5 },
      leaves: { count: 3, length: 0.26, width: 0.09, color: '#4f9a44' },
    }),
    size: [0.8, 1.6],
    tints: ['#ff7aa8', '#ffd166', '#ffffff', '#b48cff', '#ff9a62'],
    where: { density: 7, clumps: { size: 16, cover: 0.45 }, slope: [0, 0.35], surfaces: ['regolith'] },
    touch: 'bend',
  },
  {
    id: 'grass',
    name: 'Grass',
    shape: reeds({
      blades: { count: 7, height: 0.44, width: 0.07, spread: 0.2, lean: 0.15, color: '#4a8e3e', tip: '#93cf66', uneven: 0.5 },
    }),
    size: [0.8, 1.5],
    where: { density: 9, clumps: { size: 14, cover: 0.6 }, slope: [0, 0.5], surfaces: ['regolith'] },
    touch: 'bend',
    detail: 'light',
  },
  {
    id: 'marram',
    name: 'Marram',
    shape: reeds({
      blades: { count: 8, height: 0.62, width: 0.05, spread: 0.24, lean: 0.24, color: '#a9b06a', tip: '#e2dca0', uneven: 0.6 },
      heads: { every: 3, radius: 0.03, length: 0.16, color: '#d8c68a' },
    }),
    size: [0.8, 1.4],
    // The top of the beach: well back from the water.
    where: { density: 5, clumps: { size: 12, cover: 0.5 }, surfaces: ['sand'], nearWater: [6, 12] },
    touch: 'bend',
    detail: 'light',
  },
];
