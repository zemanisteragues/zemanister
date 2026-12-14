/**
 * The ground of Pluto: the smallest world. A smooth pale heart-shaped plain of ice about 200 m
 * across with faint polygon lines, ringed by red-brown highland with a few craters, and a row
 * of blue ice mountains along its north side, under the big moon. The geyser vents on the
 * plain are the pack's (their places are VENTS in vents.ts).
 *
 * The heart's two lobes lie to the south-east and south-west (it reaches 113 m from the
 * centre there) and its point to the north, so the room for mountains between the heart and
 * the rim is on the two northern flanks. They stand on the north-west one and behind the
 * point: seen from the station that is where the moon hangs (bearing -20), and with the sun
 * in the south-east their faces towards the plain are lit. (The first draft had them in the
 * east, against the sun: dark teeth with nothing over them.) Each peak stands at least 10 m
 * clear of the heart's edge and ends inside the drivable radius.
 */
import type { FieldGroundDef, LandformDef } from '../../contract/ground';
import { heartOutline } from '../../contract/ground';
import { CENTERS } from '../layout';

const [CX, CZ] = CENTERS.pluto;

/** The heart: 200 m across, centred on the world, its notch opening to the south where the station stands. */
export const HEART = { center: CENTERS.pluto, size: 200, bearing: 180 } as const;

/** The heart's outline: 48 points, starting in the notch. */
export const HEART_OUTLINE: readonly (readonly [number, number])[] = heartOutline(HEART.center, HEART.size, HEART.bearing, 48);

/** Is (x, z) on the heart, `margin` metres or more inside its outline? */
export function onHeart(x: number, z: number, margin = 0): boolean {
  let inside = false;
  let nearest = Infinity;
  for (let i = 0, j = HEART_OUTLINE.length - 1; i < HEART_OUTLINE.length; j = i++) {
    const [ax, az] = HEART_OUTLINE[i];
    const [bx, bz] = HEART_OUTLINE[j];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
    if (margin > 0) {
      const ex = bx - ax;
      const ez = bz - az;
      const t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
      nearest = Math.min(nearest, Math.hypot(x - ax - ex * t, z - az - ez * t));
    }
  }
  return inside && (margin <= 0 || nearest >= margin);
}

export const LANDFORMS: readonly LandformDef[] = [
  { kind: 'plain', id: 'heart', outline: HEART_OUTLINE, offset: 0, bankRun: 6, tint: 'ice', surface: 'ice', pattern: 14 },
  // The ice mountains: painted in the palette's rock colours, which are water ice here.
  { kind: 'massif', id: 'ice-peak-west', center: [CX - 79, CZ - 88], radius: 22, height: 20, ridges: 0.9 },
  { kind: 'massif', id: 'ice-peak-middle', center: [CX - 41, CZ - 113], radius: 22, height: 26, ridges: 1 },
  { kind: 'massif', id: 'ice-peak-north', center: [CX + 6, CZ - 122], radius: 20, height: 18, ridges: 0.8 },
  { kind: 'massif', id: 'ice-peak-east', center: [CX + 50, CZ - 110], radius: 18, height: 13, ridges: 0.7 },
];

export const GROUND: FieldGroundDef = {
  surface: 'field',
  // 412.5 m: the smallest grid that holds a 145 m radius and the level ground the world is
  // driven round on beyond it (worlds/check.ts: 40 m solid, the far side drawn 48 m out).
  cells: 240,
  size: 412.5,
  rimFadeStart: 180,
  rimEnd: 201,
  rim: { kind: 'curve', fall: 4 },
  paint: { peakHeight: 22, seed: 9340, strata: 0.1, tints: { ice: '#ece6dc' } },
  basins: [],
  landforms: LANDFORMS,
  craters: { count: 12, minRadius: 3, maxRadius: 9 },
  ground: {
    ground: '#8a5f52',
    groundDark: '#64443c',
    groundLight: '#b08672',
    crater: '#553a34',
    road: '#c9b6a8',
    rock: '#7fa6c8',
    rockDark: '#4f7396',
    peak: '#dcebf6',
    // The sky's horizon: blue-black.
    horizon: '#0c1424',
  },
  // Frost.
  dust: '#e0d8cc',
  fallY: -20,
  recall: 'zone',
};
