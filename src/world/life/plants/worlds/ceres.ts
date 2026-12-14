/** Ceres's plants: stands of salt lanterns between the roads, and cushions of brine moss. Neither is solid. */
import { mound, puff } from '../archetypes';
import type { PlantSpecies } from '../species';

export const CERES_PLANTS: readonly PlantSpecies[] = [
  {
    id: 'salt-lantern',
    name: 'Salt lanterns',
    shape: puff({
      stalk: { height: 1.7, radius: 0.05, color: '#9fb4c8', bend: 0.15 },
      ball: { radius: 0.42, color: '#d8f0ff', color2: '#ffffff', detail: 1, squash: 1.25, fuzz: { count: 8, length: 0.16, color: '#ffffff', glow: 0.7 } },
      extra: { count: 1, scale: 0.55 },
    }),
    size: [0.5, 1.4],
    tints: ['#ffffff', '#e4f4ff', '#f4f0ff'],
    where: { density: 1.6, clumps: { size: 24, cover: 0.5 } },
    touch: 'bend',
    give: 'lift',
    spring: 1.2,
    hold: 1.2,
    sway: { amount: 0.18, speed: 0.8 },
  },
  {
    id: 'brine-moss',
    name: 'Brine moss',
    shape: mound({
      lumps: { count: 5, radius: 0.32, height: 0.18, color: '#a8c8e0', color2: '#eef8ff' },
      spread: 0.55,
      sprigs: { count: 3, height: 0.14, color: '#ffffff', glow: 0.4 },
    }),
    size: [0.6, 1.4],
    where: { density: 3, clumps: { size: 18, cover: 0.4 }, margin: 0.8 },
    touch: 'bend',
  },
];
