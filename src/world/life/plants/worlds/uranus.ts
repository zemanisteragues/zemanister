/**
 * Uranus's plants. The world lies on its side, and so does what grows on it:
 *
 *  - Flat pines grow along the ice instead of up, and all point the same way (`URANUS_TILT`:
 *    west-north-west, away from the sun, so the long shadows run with them). They stand in
 *    groves with bare ice between, off the Rink, and snap when the rover goes through one at
 *    speed (below that they only bend: on ice nobody stops for a tree).
 *  - Combed frost: tufts of frost grass laid nearly flat the same way, as if a comb had been
 *    drawn across the whole world. Small, everywhere but the Rink, thickest round the groves;
 *    it bends under the wheels and springs back.
 *
 * The pack hands `URANUS_TILT` to the plant kit as the wind's heading, which is what the
 * frost leans along and sways with.
 */
import { conifer, reeds } from '../archetypes';
import type { PlantSpecies } from '../species';

/** The heading every plant of Uranus points along, radians. */
export const URANUS_TILT = 1.2;

export const URANUS_PLANTS: readonly PlantSpecies[] = [
  {
    id: 'flat-pine',
    name: 'Flat pines',
    shape: conifer({
      height: 4.4,
      trunk: { radius: 0.16, color: '#256f86' },
      tiers: { count: 4, radius: 1.35, taper: 0.28, droop: 0.3, color: '#2f9fb6', color2: '#b6f4f1', sides: 6 },
      lie: true,
      flat: 0.55,
    }),
    size: [0.6, 1.55],
    where: { density: 2, clumps: { size: 30, cover: 0.55 }, outside: ['rink'], margin: 1.2 },
    touch: 'snap',
    snapSpeed: 5,
    face: URANUS_TILT,
    faceJitter: 0.07,
    follow: 0.8,
    far: true,
    // It lies low but it is long: a tree's worth of detail.
    detail: 'full',
    finish: { roughness: 0.3, metalness: 0.15 },
    burst: '#b6f4f1',
  },
  {
    id: 'combed-frost',
    name: 'Combed frost',
    shape: reeds({
      blades: { count: 7, height: 0.72, width: 0.1, spread: 0.26, lean: 0.12, color: '#4fb6cc', tip: '#e8fffb', uneven: 0.45 },
      sway: 0.5,
    }),
    size: [0.7, 1.4],
    where: { density: 7, clumps: { size: 20, cover: 0.6 }, outside: ['rink'], margin: 0.8 },
    touch: 'bend',
    give: 'lean',
    spring: 4,
    // Laid over by more than a right angle's two thirds: combed, not blown.
    lean: { toward: 'wind', near: 1.1, far: 1.1 },
    follow: 0.6,
    finish: { roughness: 0.35, metalness: 0.1 },
    shadow: false,
  },
];
