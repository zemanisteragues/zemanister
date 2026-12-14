/**
 * Neptune's plants: Streamer trees and wind grass.
 *
 * Both face downwind: the pack hands `createPlants` the gale's heading as `wind`
 * (NEPTUNE_WIND). Nearly all of Neptune's floor is a place or a road, where the scatter may
 * not go, so most of them are stood by hand: the trees in planters along the pier's edges,
 * between the fins and clear of the lamps, the socks and the gaps in the rails, and four on
 * the Whistle's head; the grass in a line under the rails. Only the grove is free ground:
 * there both grow by themselves.
 */
import { FIN, FINS, GATE, HEAD, PIER } from '../../../../worlds/neptune/course';
import { reeds, ribbon } from '../archetypes';
import type { PlantSpecies, PlantSpot } from '../species';

/** The heading the gale blows towards: from the Whistle down the pier to the Lee (+Z). */
export const NEPTUNE_WIND = Math.PI;

const EDGE = PIER.width / 2;
const CX = PIER.from[0];

/** The planters along the pier: two to a fin, either side, and a pair at the gate. */
function treeSpots(): PlantSpot[] {
  const spots: PlantSpot[] = [];
  const x = EDGE - 1.6;
  for (const fin of FINS) {
    // Beside the wedge on the fin's own side; past the gap in the rails on the other.
    spots.push({ x: CX + fin.side * x, z: fin.z + 7 });
    spots.push({ x: CX - fin.side * x, z: fin.z + 9.5 });
  }
  for (const side of [-1, 1]) spots.push({ x: CX + side * x, z: GATE.z - 8 });
  // On the Whistle's head, either side of where the pier comes in.
  for (const bearing of [72, 104, 256, 288]) {
    const a = (bearing * Math.PI) / 180;
    spots.push({ x: HEAD.x + Math.sin(a) * (HEAD.radius - 2.4), z: HEAD.z - Math.cos(a) * (HEAD.radius - 2.4) });
  }
  return spots;
}

/** Wind grass under the rails of the pier, left out where a fin, a planter or a lamp stands. */
function grassSpots(): PlantSpot[] {
  const spots: PlantSpot[] = [];
  const x = EDGE - 1.05;
  const trees = treeSpots();
  for (let z = PIER.to[1] + 14; z < GATE.z - 4; z += 2.3) {
    for (const side of [-1, 1]) {
      // Clumps, not a hedge: every third one is missing, out of step on the two sides.
      if ((Math.round((z - PIER.to[1]) / 2.3) + (side > 0 ? 1 : 0)) % 3 === 0) continue;
      if (FINS.some((fin) => fin.side === side && Math.abs(z - fin.z) < 1.6)) continue;
      if (FINS.some((fin) => fin.side === side && Math.abs(z - (fin.z + FIN.wedge + 1)) < 1.5)) continue;
      if (trees.some((tree) => Math.sign(tree.x - CX) === side && Math.abs(tree.z - z) < 1.4)) continue;
      spots.push({ x: CX + side * x, z });
    }
  }
  return spots;
}

export const NEPTUNE_PLANTS: readonly PlantSpecies[] = [
  {
    id: 'streamer-tree',
    name: 'Streamer trees',
    shape: ribbon({
      trunk: { height: 4.4, radius: 0.14, top: 0.07, color: '#1f2c52', bend: 0.55 },
      ribbons: { count: 8, length: 3.8, width: 0.36, color: '#f4f8ff', color2: '#ff8f4a', sag: 0.12, span: 0.6, fan: 0.55 },
      planter: { radius: 0.62, height: 0.5, color: '#5d74a2' },
    }),
    size: [0.8, 1.25],
    spots: treeSpots(),
    // And in the grove, the one deck that is free ground.
    where: { density: 1.7, margin: 1.6, within: ['grove'] },
    touch: 'solid',
    face: 'wind',
    faceJitter: 0.12,
    follow: 0,
  },
  {
    id: 'wind-grass',
    name: 'Wind grass',
    shape: reeds({
      blades: { count: 9, height: 0.85, width: 0.08, spread: 0.32, lean: 0.14, color: '#a9cbee', tip: '#f6fbff', uneven: 0.4 },
    }),
    size: [0.7, 1.5],
    spots: grassSpots(),
    where: { density: 12, clumps: { size: 15, cover: 0.62 }, margin: 0.8, within: ['grove'] },
    touch: 'bend',
    // It lies over in the gale and shivers there.
    lean: { toward: 'wind', near: 0.5, far: 0.5 },
    sway: { amount: 0.3, speed: 5, bias: 0.6 },
    spring: 9,
  },
];
