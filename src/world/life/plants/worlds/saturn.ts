/**
 * Saturn's plants: what grows on the ring. Ice that grows, in the blue-white of the ringlets'
 * own frost, so it stands out from the tan ice it grows on.
 *
 *  - Snowflake trees: flat six-armed ice trees, taller than the rover and solid. They stand
 *    only along the margins of the bands (the outer margin of the main band, both margins of
 *    the outer band), in short rows and small stands with gaps, so every band keeps a clear
 *    lane down its middle and the trees mark where the ice ends.
 *  - Frost ferns: curled ferns of frost with a bright heart, knee high, anywhere on the ice in
 *    drifts. They snap when driven through. Their hearts are what shows of the ring where it
 *    runs through the planet's shadow.
 *  - Rime tufts: low cushions of frost between the ferns, which give way under the wheels.
 *
 * The inner band grows ferns and tufts only: it is narrow, and its ice is half see-through.
 */
import { BANDS } from '../../../../worlds/saturn/ground';
import { CENTERS } from '../../../../worlds/layout';
import { fern, flake, mound } from '../archetypes';
import type { PlantSpecies } from '../species';

const [CX, CZ] = CENTERS.saturn;

/**
 * The margins the trees keep to, as distances from the planet's centre: [from, to]. Between
 * them lies each band's lane.
 */
export const SATURN_TREE_MARGINS: readonly (readonly [number, number])[] = [
  [BANDS.main[1] - 6, BANDS.main[1] - 2.2],
  [BANDS.outer[0] + 2.2, BANDS.outer[0] + 5.2],
  [BANDS.outer[1] - 5.6, BANDS.outer[1] - 2.2],
];

function onMargin(x: number, z: number): boolean {
  const r = Math.hypot(x - CX, z - CZ);
  for (const [from, to] of SATURN_TREE_MARGINS) if (r >= from && r <= to) return true;
  return false;
}

export const SATURN_PLANTS: readonly PlantSpecies[] = [
  {
    id: 'snowflake-tree',
    name: 'Snowflake trees',
    shape: flake({
      height: 4.6,
      trunk: { radius: 0.16, color: '#7fa6d0' },
      star: { arms: 6, radius: 1.75, width: 0.3, color: '#b4dcff', tip: '#ffffff', barbs: 2, glow: 0.25 },
    }),
    size: [0.7, 1.3],
    // Dense on the little ground it may take: the margins are a few metres wide. (The three
    // densities together are kept low: a cell of plants is planned in one step of the stream,
    // and on a cold page a cell at twice these numbers took 5.8 ms of the 6 a step may take.)
    where: { density: 3.6, clumps: { size: 34, cover: 0.6 }, margin: 1.2, only: onMargin },
    touch: 'solid',
    // Each star faces across its band, so a row of them reads from the lane.
    face: 'center',
    faceJitter: 0.5,
    finish: { roughness: 0.22, metalness: 0.25 },
  },
  {
    id: 'frost-fern',
    name: 'Frost ferns',
    shape: fern({
      fronds: { count: 7, length: 0.95, width: 0.3, rise: 0.5, droop: 0.05, color: '#9fd2f2', tip: '#ffffff', curl: 0.9, rows: 2 },
      heart: { radius: 0.09, color: '#e8f6ff', glow: 1.1 },
    }),
    size: [0.7, 1.7],
    where: { density: 4, clumps: { size: 20, cover: 0.55 }, margin: 1 },
    touch: 'snap',
    follow: 0,
    finish: { roughness: 0.3, metalness: 0.15 },
  },
  {
    id: 'rime-tuft',
    name: 'Rime tufts',
    shape: mound({ lumps: { count: 3, radius: 0.34, height: 0.22, color: '#cfe6f6', color2: '#ffffff' }, spread: 0.42, sprigs: { count: 5, height: 0.32, color: '#e8f6ff' } }),
    size: [0.6, 1.4],
    where: { density: 3.2, clumps: { size: 14, cover: 0.5 }, margin: 0.8 },
    touch: 'bend',
    finish: { roughness: 0.35, metalness: 0.1 },
  },
];
