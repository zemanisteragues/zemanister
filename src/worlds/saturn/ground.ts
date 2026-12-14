/**
 * The ground of Saturn's rings: three flat bands of ice at y = 0 round the world's centre,
 * with two gaps a 3 m hop clears, and the lip of the wormhole on bearing 148, and the void
 * beyond. No kerbs. The planet in the middle (a
 * real banded globe 110 m in radius, sunk to its equator in the ring plane) is the pack's and
 * is no ground; neither is what the pack draws the bands as (ringlets, with the planet's
 * shadow across them: pack/rings.ts hides the plain slabs these shapes are drawn as by default).
 *
 * A fallen rover is put back where it last stood safely.
 */
import type { PlatformGroundDef, PlatformShape } from '../../contract/ground';
import { WORMHOLE, wormholePoint } from '../../contract/wormhole';
import { CENTERS } from '../layout';

/** The bands, inner to outer: [inner radius, outer radius] in metres from the centre. Gaps of 6 m and 9 m. */
export const BANDS = {
  inner: [150, 162],
  main: [168, 198],
  outer: [207, 225],
} as const;

/** Radius of the planet's globe at the centre. */
export const GLOBE_RADIUS = 110;

export const SHAPES: readonly PlatformShape[] = [
  // Dusky and half see-through (the look is the pack's): narrow, and the nearest to the planet.
  { kind: 'ring', id: 'inner-band', center: CENTERS.saturn, inner: BANDS.inner[0], outer: BANDS.inner[1], surface: 'ice', color: '#8f8676' },
  // Bright ice, 1150 m round on its mid-line.
  { kind: 'ring', id: 'main-band', center: CENTERS.saturn, inner: BANDS.main[0], outer: BANDS.main[1], surface: 'ice', color: '#f2ecdc' },
  { kind: 'ring', id: 'outer-band', center: CENTERS.saturn, inner: BANDS.outer[0], outer: BANDS.outer[1], surface: 'ice', color: '#d9d2c0' },
  // The lip of the wormhole (src/world/wormhole.ts): a tongue of ice off the outer band that pokes into the glass.
  { kind: 'disc', id: WORMHOLE.ends.saturn.lip.id, center: wormholePoint(CENTERS.saturn, WORMHOLE.ends.saturn.bearing, WORMHOLE.ends.saturn.lip.r), radius: WORMHOLE.ends.saturn.lip.radius, surface: WORMHOLE.ends.saturn.lip.surface, color: WORMHOLE.ends.saturn.lip.color },
];

export const GROUND: PlatformGroundDef = {
  surface: 'platforms',
  shapes: SHAPES,
  thickness: 0.8,
  ground: {
    ground: '#d9d2c0',
    groundDark: '#8f8676',
    groundLight: '#f2ecdc',
    crater: '#6f675a',
    road: '#fff6e0',
    rock: '#b8ae98',
    rockDark: '#7a7262',
    peak: '#f6f0e2',
    // The sky's horizon: black, a little warm.
    horizon: '#0c0b0a',
  },
  // Ice grains.
  dust: '#efe8d8',
  fallY: -30,
  recall: 'last-safe',
};
