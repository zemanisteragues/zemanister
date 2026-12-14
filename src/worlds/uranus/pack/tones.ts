/**
 * The colours and the one direction everything on Uranus is built from.
 *
 * THE TILT. The world lies on its side, and what stands on it shows it: the flat pines all
 * point one way, the lamp posts all lean that way, the houses are tipped over towards it.
 * That way is `URANUS_TILT` (a heading: west-north-west, away from the sun, so the long
 * shadows run with it).
 */
import { CENTERS } from '../../layout';
import { URANUS_TILT } from '../../../world/life/plants/worlds/uranus';

export const WORLD = 'uranus' as const;
export const [CX, CZ] = CENTERS.uranus;

/** Heading everything leans and points along, radians. */
export const TILT = URANUS_TILT;
/** The same as a unit vector on the ground: [x, z]. */
export const TILT_X = -Math.sin(TILT);
export const TILT_Z = -Math.cos(TILT);

/** Ice, from pale to deep, and the rubber of the mat. */
export const ICE = {
  pale: '#e6faf7',
  light: '#c9eeec',
  mid: '#9fd6d8',
  shade: '#74b4bc',
  deep: '#4d8f9c',
  blue: '#5fb4d0',
} as const;
export const RUBBER = '#2f4f5a';
export const RUBBER_DARK = '#223a44';

/** The station's paint: the kit's hull and trim, with the world's own mint for what is lit. */
export const MINT = '#8fe0d8';
export const MINT_BRIGHT = '#b8fff4';
/** Warm light in a cold place: doors, windows, lamps. */
export const WARM = '#ffc46b';
/** The marks of the long slide: signal orange for the pin and the hack line, deep teal for the rings. */
export const SIGNAL = '#ff7a3d';
export const RING_TEAL = '#1f8f9c';

/**
 * The slice point of the place that is being built (`WorldHost.breath` of its site): a place's
 * factory awaits it between pieces of work, so that no piece is longer than a few milliseconds
 * and the loader can time each.
 */
export type Breath = (label?: string) => Promise<void>;
