/**
 * The Wheel's plants: a meadow. Tufts of wheel grass all round the ring, and wheel bloom, a
 * low shrub in pale flower, in drifts between the road and the walls. Neither is solid: the
 * trees of the Wheel are its groves, which belong to the pack and stand all the way round
 * (worlds/wheel/pack/land.ts), where these are grown by cell near the rover.
 *
 * Both are shapes the catalogue already draws (reeds, a mound): no program is added. They
 * grow on open meadow only ('regolith': not the road, the landing place or the glass walk),
 * and the world's fence keeps them 12 m off the Meridian, where the strip's two ends meet.
 */
import { mound, reeds } from '../archetypes';
import type { PlantSpecies } from '../species';

export const WHEEL_PLANTS: readonly PlantSpecies[] = [
  {
    id: 'wheel-grass',
    name: 'Wheel grass',
    shape: reeds({
      blades: { count: 7, height: 0.5, width: 0.07, spread: 0.22, lean: 0.18, color: '#4f9440', tip: '#a6d672', uneven: 0.5 },
    }),
    size: [0.8, 1.5],
    where: { density: 8, clumps: { size: 14, cover: 0.6 }, slope: [0, 0.5], surfaces: ['regolith'] },
    touch: 'bend',
    detail: 'light',
  },
  {
    id: 'wheel-bloom',
    name: 'Wheel bloom',
    shape: mound({
      lumps: { count: 4, radius: 0.5, height: 0.55, color: '#3f7f3c', color2: '#7fb85e' },
      spread: 0.7,
      sprigs: { count: 5, height: 0.26, color: '#fff0c4' },
    }),
    size: [0.8, 1.4],
    tints: ['#ffffff', '#fff2d0', '#f0f6ff'],
    where: { density: 1.2, clumps: { size: 22, cover: 0.45 }, slope: [0, 0.45], surfaces: ['regolith'], margin: 1.2 },
    touch: 'snap',
    burst: '#6fa85a',
  },
];
