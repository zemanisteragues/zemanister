/**
 * Pluto's plants: Frost puffs over the red-brown highland, and pale heart moss in a band
 * along the edge of the plain. Neither is solid: a rover that comes down among them (it is
 * thrown about a good deal here) lifts the puffs' heads and flattens the moss, and both
 * come back.
 */
import { mound, puff } from '../archetypes';
import type { PlantSpecies } from '../species';

export const PLUTO_PLANTS: readonly PlantSpecies[] = [
  {
    id: 'frost-puff',
    name: 'Frost puffs',
    // Their heads drift slowly upward when touched and settle again.
    shape: puff({
      stalk: { height: 2.1, radius: 0.07, color: '#b9cbe6', bend: 0.25 },
      ball: { radius: 0.72, color: '#dbe9ff', color2: '#ffffff', detail: 1, squash: 0.9, fuzz: { count: 14, length: 0.3, color: '#ffffff', glow: 0.6 } },
      extra: { count: 2, scale: 0.5 },
    }),
    // From knee-high sprouts to old ones twice the rover's height.
    size: [0.5, 1.6],
    tints: ['#ffffff', '#eaf2ff', '#fff2f5'],
    // Groves on the highland with open ground between them; none on the ice.
    where: { density: 1.8, clumps: { size: 30, cover: 0.55 }, outside: ['heart'] },
    touch: 'bend',
    give: 'lift',
    spring: 1,
    hold: 1.8,
    sway: { amount: 0.22, speed: 0.7 },
  },
  {
    id: 'heart-moss',
    name: 'Heart moss',
    shape: mound({
      lumps: { count: 5, radius: 0.34, height: 0.2, color: '#d99aa8', color2: '#ffe2e8' },
      spread: 0.55,
      sprigs: { count: 4, height: 0.16, color: '#fff0f3', glow: 0.5 },
    }),
    size: [0.7, 1.6],
    // A band along the edge of the heart: 4 m in from its outline, 12 m out.
    where: { density: 9, within: ['heart'], edge: [4, 12], margin: 0.8 },
    touch: 'bend',
  },
];
