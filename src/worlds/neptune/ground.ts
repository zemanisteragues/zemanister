/**
 * The ground of Neptune: platforms at y = 0. The Lee (the port's disc), the pier (the road
 * 'pier'), a round head under the Whistle at its far end, the deck in the lee of the wall
 * where the Kitefolk live, and the Streamer Grove on the Lee's other side: the one deck that
 * is neither a place nor a road, so the one where the plant scatter may grow. The windbreak
 * wall, the eight fins, the rails and the wind itself (a `rover.addPush`) are the pack's.
 *
 * The decks are dark slate under a pale horizon: plating in the sky's own blue was one colour
 * with it from the pad, and the pier could not be seen leaving the Lee.
 *
 * Over an edge the rover is put back where it last stood safely.
 */
import type { PlatformGroundDef, PlatformShape } from '../../contract/ground';
import { GROVE, HEAD, VILLAGE } from './course';

export const SHAPES: readonly PlatformShape[] = [
  // Under the Whistle, the 30 m mast at the pier's upwind end.
  { kind: 'disc', id: 'whistle-head', center: [HEAD.x, HEAD.z], radius: HEAD.radius, color: '#46587f' },
  // Joined to the Lee on its east side: where the Kitefolk live.
  { kind: 'disc', id: 'lee-village', center: [VILLAGE.x, VILLAGE.z], radius: VILLAGE.radius, color: '#4d5f86' },
  // Joined to the Lee on its west side: streamer trees and wind grass.
  { kind: 'disc', id: 'grove', center: [GROVE.x, GROVE.z], radius: GROVE.radius, color: '#3f5a78' },
];

export const GROUND: PlatformGroundDef = {
  surface: 'platforms',
  shapes: SHAPES,
  thickness: 1,
  ground: {
    // Deck plating. The port's disc is this mixed towards `road`.
    ground: '#3c4d74',
    groundDark: '#2a3858',
    groundLight: '#9fb8dc',
    crater: '#26324e',
    // The pier: paler, so it reads as the way out of the Lee.
    road: '#5d74a2',
    // Blocks of blue ice, set down in the grove.
    rock: '#7fa6d6',
    rockDark: '#4a6ea6',
    peak: '#e4eefc',
    // The sky's horizon: pale blue under the deepest blue.
    horizon: '#7fa8e0',
  },
  dust: '#cfe0f6',
  fallY: -30,
  recall: 'last-safe',
};
