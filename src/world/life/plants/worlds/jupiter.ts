/**
 * Jupiter's plants: sky kelp and anvil moss.
 *
 * KELP rises out of the cloud tops past the edges of the decks, where the scatter may not go
 * (it is void): it stands on `spots`, each with its root far below the deck and its head and
 * glowing bladders well above the kerb. `kelpSpots` rings every deck with them from the
 * world's data (the port's disc included: it is what sways beyond the kerb when the ramp
 * comes down) and lines the bridges; move a deck and the kelp moves with it. The pack stands
 * a tuft of cloud under each (`kelpRoots`), so a stalk comes out of cloud and not out of air.
 *
 * MOSS grows in the planters that sit against the kerbs (as spots: see pack/rims.ts, which
 * the deck furniture reads too), and in patches on what plating is free: the small decks and
 * the rim of the main deck, off the floor the stomp is played on.
 */
import { WORLDS } from '../../../../config';
import { onDeck } from '../../../../worlds/check';
import { TENDERS, tenderMiddle } from '../../../../worlds/jupiter/pack/layout';
import { PLANTER, discs, planterSpots } from '../../../../worlds/jupiter/pack/rims';
import type { PlatformWorldDef } from '../../../../contract/world';
import { kelp, mound } from '../archetypes';
import type { PlantSpecies, PlantSpot } from '../species';

/** Height of the kelp's model at size 1, metres. */
const KELP_HEIGHT = 25;

/** Deterministic 0 … 1 from two integers: the kelp stands the same on every visit. */
function hash(a: number, b: number): number {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Kelp round the edge of every deck, about `gap` metres apart, `out` metres beyond the edge,
 * and beside every bridge. Each stands a little differently: its size, its distance from the
 * edge, how far above the deck its head comes.
 */
export function kelpSpots(gap = 11.5, out = 4.6): PlantSpot[] {
  const world = WORLDS.jupiter as PlatformWorldDef;
  const spots: PlantSpot[] = [];
  /** Nothing of a deck within 3.4 m: a stalk never comes up through a floor. */
  const free = (x: number, z: number): boolean => {
    for (let a = 0; a < 8; a++) if (onDeck(world, x + Math.sin(a * 0.785) * 3.4, z + Math.cos(a * 0.785) * 3.4)) return false;
    return !onDeck(world, x, z);
  };
  // The flight films a landing and a lift-off from 40 m east (or west) and 68 m south of the
  // pad, out over nothing: a stalk on that line stood across the rocket as it touched down.
  const filmed = (x: number, z: number): boolean => {
    for (const side of [-1, 1]) {
      const cx = world.pad.x + side * 40;
      const cz = world.pad.z + 68;
      const ux = world.pad.x - cx;
      const uz = world.pad.z - cz;
      const t = Math.min(1, Math.max(0, ((x - cx) * ux + (z - cz) * uz) / (ux * ux + uz * uz)));
      if (Math.hypot(x - cx - ux * t, z - cz - uz * t) < 6) return true;
    }
    return false;
  };
  const stand = (x: number, z: number, n: number): void => {
    if (!free(x, z) || filmed(x, z)) return;
    // Not through an airship that rides at a line there, nor across the line itself.
    for (const tender of TENDERS) {
      const middle = tenderMiddle(tender);
      if (Math.hypot(x - tender.nose.x, z - tender.nose.z) < 5.5 || Math.hypot(x - middle.x, z - middle.z) < 7) return;
    }
    const size = 0.82 + 0.42 * hash(n, 1);
    // Its head stands 5 to 12 m over the deck; the rest of it is below.
    const head = 5 + 7 * hash(n, 2);
    spots.push({ x, z, y: head - KELP_HEIGHT * size, size });
  };
  let n = 0;
  for (const disc of discs()) {
    const reach = disc.radius + out;
    const count = Math.max(3, Math.round((2 * Math.PI * reach) / gap));
    for (let k = 0; k < count; k++, n++) {
      const bearing = ((k + 0.25 + 0.5 * hash(n, 3)) / count) * Math.PI * 2;
      // The Eye looks north at the storm: nothing grows across that view.
      if (disc.id === 'eye' && Math.cos(bearing) > 0.2) continue;
      const far = reach + 2.2 * hash(n, 4);
      stand(disc.x + Math.sin(bearing) * far, disc.z - Math.cos(bearing) * far, n);
    }
  }
  for (const road of world.roads) {
    // The balcony is walked for its view: only the bridges are lined.
    if (road.id === 'eye-balcony') continue;
    for (let i = 0; i + 1 < road.points.length; i++) {
      const [ax, az] = road.points[i];
      const [bx, bz] = road.points[i + 1];
      const length = Math.hypot(bx - ax, bz - az);
      const count = Math.max(1, Math.round(length / (gap * 1.2)));
      for (let k = 0; k < count; k++, n++) {
        const t = (k + 0.5) / count;
        const side = n % 2 === 0 ? 1 : -1;
        const off = road.width / 2 + out + 1.5 * hash(n, 5);
        stand(ax + (bx - ax) * t - ((bz - az) / length) * side * off, az + (bz - az) * t + ((bx - ax) / length) * side * off, n);
      }
    }
  }
  return spots;
}

const KELP_SPOTS = kelpSpots();

/** Where each stalk's root is: the pack stands a tuft of cloud there. */
export function kelpRoots(): { x: number; z: number; y: number }[] {
  return KELP_SPOTS.map((spot) => ({ x: spot.x, z: spot.z, y: spot.y ?? -16 }));
}

/** Three cushions of moss along every planter, on its soil. */
function planterMoss(): PlantSpot[] {
  const spots: PlantSpot[] = [];
  planterSpots().forEach((planter, n) => {
    // The planter runs across its heading (a piece's length is its X).
    const ax = Math.cos(planter.heading);
    const az = -Math.sin(planter.heading);
    for (let k = -1; k <= 1; k++) {
      const along = k * PLANTER.halfLength * 0.62 + (hash(n, k + 7) - 0.5) * 0.2;
      spots.push({ x: planter.x + ax * along, z: planter.z + az * along, y: PLANTER.soil, size: 0.9 + 0.5 * hash(n, k + 11), heading: hash(n, k + 17) * 6.28 });
    }
  });
  return spots;
}

export const JUPITER_PLANTS: readonly PlantSpecies[] = [
  {
    id: 'sky-kelp',
    name: 'Sky kelp',
    shape: kelp({
      height: KELP_HEIGHT,
      // A gentle wave: with a wide one the part that shows over a kerb stood at a slant, like a pole.
      stalk: { radius: 0.44, color: '#6a3f26', tip: '#c98a48', wave: 0.55 },
      leaves: { count: 11, length: 4.4, width: 1.9, color: '#8f5a2a', tip: '#e2ad62' },
      bladders: { count: 7, radius: 0.66, color: '#ffd89a', glow: 1.3 },
    }),
    size: [0.82, 1.24],
    spots: KELP_SPOTS,
    // Out of reach beyond the edge: nothing ever touches it.
    touch: 'bend',
    sway: { amount: 1.5, speed: 0.8 },
    shadow: false,
    far: true,
  },
  {
    id: 'anvil-moss',
    name: 'Anvil moss',
    shape: mound({
      lumps: { count: 4, radius: 0.36, height: 0.3, color: '#4f7a52', color2: '#a9cc7e', flat: true },
      spread: 0.5,
      sprigs: { count: 5, height: 0.24, color: '#e2f09a' },
    }),
    size: [0.7, 1.5],
    spots: planterMoss(),
    where: { density: 6, clumps: { size: 13, cover: 0.55 }, margin: 1 },
    touch: 'bend',
    follow: 0,
  },
];
