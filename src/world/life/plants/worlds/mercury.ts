/**
 * Mercury's plants: Shutterblooms and spike cacti. Both stand open in the dark and shut
 * wherever the light reaches them, so each looks one way west of the dawn line (the
 * 'night-side' of the world's ground) and another way east of it.
 *
 *   spike cacti     tall silver-thorned columns. In the dark their arms are out and their
 *                   crown is spread; in the light they are bare shut columns, paler.
 *   Shutterblooms   silver metal flowers round a cold light: open rosettes in the dark, shut
 *                   buds in the day, and half way across the line itself. They also fold
 *                   shut when the rover brushes them, and open again.
 *
 * The cacti are solid: a rover that meets one stops dead. So they keep off the middle of the
 * world (none on the dial round the Gnomon, which the world's data keeps bare, and none within
 * ten metres of it, where the dawn run is driven tightest), off the inner verge of the Rim
 * Run, and off the berth of every ray, which is wider than the bare lane down its middle.
 */
import { CENTERS } from '../../../../worlds/layout';
import { SOLID_RING, onRayBerth } from '../../../../worlds/mercury/places';
import { bottle, crystal } from '../archetypes';
import type { PlantSpecies } from '../species';

const [CX] = CENTERS.mercury;

/** Half the width of the band across the dawn line in which a bloom is neither open nor shut. */
const TWILIGHT = 7;

/** 0 in the night, 1 in the day, and in between across the dawn line (which runs north and south through the centre). */
function daylight(x: number): number {
  const t = Math.min(1, Math.max(0, (x - CX + TWILIGHT) / (2 * TWILIGHT)));
  return t * t * (3 - 2 * t);
}

/**
 * Where a cactus may stand: not beside a ray, where a rover is driven at its top speed. (That
 * and the narrower ring take a third of their ground away; they stand a little thicker on the
 * rest, so there are as many of them as before.)
 */
function offTheRays(x: number, z: number): boolean {
  return !onRayBerth(x, z);
}

export const MERCURY_PLANTS: readonly PlantSpecies[] = [
  {
    id: 'spike-cactus',
    name: 'Spike cacti',
    shape: bottle({
      height: 3.2,
      body: { base: 0.34, belly: 0.5, neck: 0.3, bellyAt: 0.45, color: '#3d4b55', color2: '#52656f', sides: 6 },
      spikes: { rows: 4, per: 6, length: 0.34, color: '#dfe6ee' },
      arms: { count: 2, at: 0.42, reach: 0.85, rise: 1.1, radius: 0.2 },
      // The crown holds a little cold light: a cactus is solid, and must be seen in the dark.
      tuft: { kind: 'spikes', count: 5, length: 0.5, width: 0.1, color: '#c9d2dc', tip: '#ffffff', glow: 1.3 },
    }),
    size: [0.7, 1.35],
    where: { density: 0.8, clumps: { size: 34, cover: 0.5 }, within: ['night-side'], ring: SOLID_RING, only: offTheRays },
    touch: 'solid',
    finish: { roughness: 0.5, metalness: 0.35 },
  },
  {
    id: 'spike-cactus-shut',
    name: 'Spike cacti',
    // The same plant in the light: arms folded away, thorns laid flat, the crown drawn in.
    shape: bottle({
      height: 3.0,
      body: { base: 0.32, belly: 0.4, neck: 0.22, bellyAt: 0.4, color: '#75838c', color2: '#8c9aa3', sides: 6 },
      spikes: { rows: 3, per: 6, length: 0.1, color: '#eef2f6' },
      tuft: { kind: 'ball', count: 1, length: 0.3, color: '#dfe6ee' },
    }),
    size: [0.7, 1.35],
    where: { density: 0.72, clumps: { size: 34, cover: 0.5 }, outside: ['night-side'], ring: SOLID_RING, only: offTheRays },
    touch: 'solid',
    finish: { roughness: 0.35, metalness: 0.55 },
  },
  {
    id: 'shutterbloom',
    name: 'Shutterblooms',
    shape: crystal({
      stem: { height: 0.55, radius: 0.045, color: '#59636e' },
      petals: { count: 7, length: 0.62, width: 0.2, open: 1.15, color: '#b9c3d0', tip: '#f4f8ff', style: 'blade', rows: 2 },
      core: { radius: 0.12, color: '#bfe4ff', glow: 1.6 },
      leaves: { count: 3, length: 0.4, width: 0.12, color: '#6d7884' },
    }),
    size: [0.8, 1.7],
    where: { density: 5.5, clumps: { size: 22, cover: 0.6 } },
    touch: 'bend',
    give: 'fold',
    // Shut where the light falls.
    pose: (x) => daylight(x),
    finish: { roughness: 0.3, metalness: 0.7 },
  },
];
