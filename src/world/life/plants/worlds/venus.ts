/**
 * What grows on Venus.
 *
 *   Ember trees     black glass trunks that fork into bare boughs, each tipped with a glowing
 *                   orange bulb. They stand in groves on the open basalt and keep off the
 *                   volcano, whose cone stays bare. Solid: a trunk stops a rover.
 *   Ember shoots    the same tree, young: a single black stem with one bulb, knee-high to a
 *                   rover. They come up between the groves and fold over when driven through.
 *   Chimney corals  low clay-coloured stacks with a glowing cup at each mouth, in clumps
 *                   within a few metres of lava: round the lake and along both channels, the
 *                   cone's flank included. They snap.
 *
 * Bulbs and cups glow; nothing else here is lit, so a grove shows through the haze as a
 * scatter of small lights before its trunks do.
 */
import { coral } from '../archetypes';
import type { PlantSpecies } from '../species';

export const VENUS_PLANTS: readonly PlantSpecies[] = [
  {
    id: 'ember-tree',
    name: 'Ember trees',
    shape: coral({
      height: 5.6,
      stem: { radius: 0.3, color: '#141017', tip: '#2b1f26' },
      branch: { levels: 2, per: 3, spread: 0.72, shrink: 0.66, lift: 0.3 },
      tips: { kind: 'bulb', size: 0.3, color: '#ff8a3c', glow: 1.8 },
    }),
    size: [0.7, 1.4],
    // Groves on level ground: the cone's flank (0.35) is left to the corals.
    where: { density: 1.15, clumps: { size: 34, cover: 0.5 }, slope: [0, 0.28] },
    touch: 'solid',
    finish: { roughness: 0.25, metalness: 0.3 },
  },
  {
    id: 'ember-shoot',
    name: 'Ember trees',
    shape: coral({
      height: 1.25,
      stem: { radius: 0.07, color: '#141017', tip: '#2b1f26', sides: 4 },
      branch: { levels: 1, per: 2, spread: 0.5, shrink: 0.6, lift: 0.5 },
      tips: { kind: 'bulb', size: 0.12, color: '#ff8a3c', glow: 1.6 },
    }),
    size: [0.7, 1.5],
    where: { density: 2.6, clumps: { size: 22, cover: 0.7 }, slope: [0, 0.3] },
    touch: 'bend',
    give: 'lean',
    spring: 3.5,
    finish: { roughness: 0.25, metalness: 0.3 },
  },
  {
    id: 'chimney-coral',
    name: 'Chimney corals',
    shape: coral({
      height: 1.15,
      stem: { radius: 0.14, color: '#5c4034', tip: '#8a5a40', sides: 5 },
      branch: { levels: 1, per: 4, spread: 0.5, shrink: 0.8, lift: 0.6 },
      tips: { kind: 'cup', size: 0.14, color: '#ffb14a', glow: 1.5 },
    }),
    size: [0.7, 1.7],
    where: { density: 8, clumps: { size: 14, cover: 0.7 }, nearWater: [0.5, 11] },
    touch: 'snap',
  },
];
