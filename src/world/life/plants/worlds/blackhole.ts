/**
 * The black hole's plants: glass reeds and spiral vines. Both lean towards the centre, more
 * steeply the nearer they stand to it: at the rim of the disc and on the station a reed
 * leans 0.34 rad, its tip a third of its height nearer the hole than its root (half a
 * metre), and a vine 0.28 rad (a metre at its tip); at the Safe Line they lie half over
 * (0.9 and 0.8 rad). That is how they grew. On top of it they strain towards the hole and
 * bow to each crest of the surge that runs in through them (the plant shader reads the lean
 * of the picture: src/contract/lean.ts; this world asks for it in its pack/tide.ts).
 *
 * WHERE. By themselves they grow on the outer disc, from just outside the Safe Line to the
 * rim (inside the line is the dive's course, kept bare by the world's data), in patches with
 * open glow between. On the station, whose deck the scatter leaves alone, reeds stand by hand
 * in the planters along the rim, and four vines rise past the deck's southern edge from below.
 *
 * COLOUR. The ground here is its own light, orange to violet, so both are cool and pale to
 * stand out against it: the reeds blue-white glass, the vines violet with pale bladders.
 */
import { PLANTERS, STATION } from '../../../../worlds/blackhole/pack/layout';
import { kelp, reeds } from '../archetypes';
import type { PlantSpecies, PlantSpot } from '../species';

/** Three clumps of reeds along each planter (which lies across the line to the station's centre). */
function planterSpots(): PlantSpot[] {
  const spots: PlantSpot[] = [];
  for (const at of PLANTERS) {
    const dx = at.x - STATION.x;
    const dz = at.z - STATION.z;
    const d = Math.hypot(dx, dz) || 1;
    // Along the trough: a quarter turn from the line to the centre.
    const tx = -dz / d;
    const tz = dx / d;
    for (const along of [-0.85, 0, 0.85]) spots.push({ x: at.x + tx * along, z: at.z + tz * along, y: 0.5, size: 0.9 + 0.25 * Math.abs(along) });
  }
  return spots;
}

/**
 * Vines that climb past the station's southern rim from below the deck, either side of where
 * a rover arrives. They root 2.5 m outside the rim, because they come in over it as they
 * rise: the lean they grew with (0.28 rad out here) and the strain towards the hole bring the
 * stalk's axis 1.2 m nearer the deck by deck level and 1.7 m by the rail's top (1.9 and 2.7 m
 * at the fullest crest of the surge), and the stalk coils 0.6 m round that. Those are the two
 * at 158 and 202, which lean all but straight at the deck; the outer two come in less. Steady,
 * a stalk clears the rim by 0.6 m and the rail by 0.5. At the fullest crest its axis is still
 * 0.3 m outside the rail at the rail's top, and the inmost turn of the coil may pass 0.4 m
 * inside it for that moment. Reckoned, not driven.
 */
function rimVines(): PlantSpot[] {
  return [138, 158, 202, 222].map((bearing, i) => {
    const a = (bearing * Math.PI) / 180;
    const r = STATION.radius + 2.5;
    return { x: STATION.x + Math.sin(a) * r, z: STATION.z - Math.cos(a) * r, y: -2.6, size: 1.25 + 0.15 * (i % 2) };
  });
}

export const BLACKHOLE_PLANTS: readonly PlantSpecies[] = [
  {
    id: 'spiral-vine',
    name: 'Spiral vines',
    shape: kelp({
      height: 3.6,
      stalk: { radius: 0.11, color: '#b9a2ff', tip: '#ffffff', coil: { radius: 0.42, turns: 2.2 } },
      bladders: { count: 5, radius: 0.15, color: '#d8f6ff', glow: 1.7 },
    }),
    size: [0.7, 1.4],
    where: { density: 0.8, clumps: { size: 30, cover: 0.5 }, margin: 2 },
    spots: rimVines(),
    touch: 'bend',
    face: 'center',
    lean: { toward: 'center', near: 0.8, far: 0.28, from: 100, to: 190 },
    sway: { amount: 0.25, speed: 1.1 },
    follow: 0,
  },
  {
    id: 'glass-reed',
    name: 'Glass reeds',
    shape: reeds({
      blades: { count: 8, height: 1.5, width: 0.07, spread: 0.26, lean: 0.1, color: '#6fd0ff', tip: '#f2ffff', glow: 1.0, uneven: 0.45 },
      heads: { every: 3, radius: 0.06, length: 0.16, color: '#ffffff', glow: 1.8 },
    }),
    size: [0.7, 1.5],
    where: { density: 5, clumps: { size: 20, cover: 0.55 }, margin: 1.2 },
    spots: planterSpots(),
    touch: 'bend',
    face: 'center',
    lean: { toward: 'center', near: 0.9, far: 0.34, from: 100, to: 190 },
    follow: 0,
    spring: 7,
    finish: { roughness: 0.25, metalness: 0.2 },
  },
];
