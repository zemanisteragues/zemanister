/**
 * The ground of the black hole: platforms at y = 0. The accretion disc, a flat
 * annulus from 34 m to 190 m round the centre; the station's platform to the south (the
 * port's disc); the pier between them (the road 'now-pier'); and the lip of the wormhole's far
 * mouth on bearing 160. The glow of the disc in bands from
 * dim violet at the rim to white-hot at the hole, the hole itself (a matte-black sphere 30 m
 * in radius, half sunk in the disc), the ring of light at 33 m and the pull towards the centre
 * (a `rover.addPush`) are the pack's.
 *
 * Inside 34 m there is no ground: the rover falls in. That is not a punishment: the pack
 * stows the rover, plays the fall and puts it back at the station. Anywhere else, over an
 * edge, the rover is put back where it last stood safely.
 */
import type { PlatformGroundDef, PlatformShape } from '../../contract/ground';
import { WORMHOLE, wormholePoint } from '../../contract/wormhole';
import { CENTERS } from '../layout';

/** The accretion disc: inner and outer radius in metres, and the radius of the hole's sphere inside it. */
export const DISC = { inner: 34, outer: 190 } as const;
export const HOLE_RADIUS = 30;

/** Radius of the Safe Line painted on the disc: where the dive starts and ends. */
export const SAFE_LINE = 100;

export const SHAPES: readonly PlatformShape[] = [
  { kind: 'ring', id: 'accretion-disc', center: CENTERS.blackhole, inner: DISC.inner, outer: DISC.outer, color: '#6a3fa0' }, // lighter than the brief's: nearly black on black, the floor's edge could not be seen
  // The Safe Line, as a hair of deck lying on the disc (as the pier does): it is the one line on
  // this world a visitor steers by, and the map draws a world of decks from its shapes alone.
  { kind: 'ring', id: 'safe-line', center: CENTERS.blackhole, inner: SAFE_LINE - 0.4, outer: SAFE_LINE + 0.4, color: '#8fe9ff' },
  // The lip of the wormhole's far mouth (src/world/wormhole.ts): a tongue of plating off the disc's rim that pokes into the glass.
  { kind: 'disc', id: WORMHOLE.ends.blackhole.lip.id, center: wormholePoint(CENTERS.blackhole, WORMHOLE.ends.blackhole.bearing, WORMHOLE.ends.blackhole.lip.r), radius: WORMHOLE.ends.blackhole.lip.radius, surface: WORMHOLE.ends.blackhole.lip.surface, color: WORMHOLE.ends.blackhole.lip.color },
];

export const GROUND: PlatformGroundDef = {
  surface: 'platforms',
  shapes: SHAPES,
  thickness: 0.6,
  ground: {
    // Dim violet at the rim, signal orange in the middle, near white at the hole.
    ground: '#3a1f5c',
    groundDark: '#1c0f33',
    groundLight: '#ff8a3d',
    crater: '#0a0612',
    road: '#ffd9a8',
    rock: '#2a1a40',
    rockDark: '#140a22',
    peak: '#fff2dc',
    // The sky's horizon: black.
    horizon: '#020309',
  },
  dust: '#ffb46a',
  fallY: -30,
  recall: 'last-safe',
};
