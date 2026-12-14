/**
 * The ground of Jupiter: platforms at y = 0 in the cloud tops. A main deck (joined to the
 * port's disc, so the floor is solid for well over 30 m round the pad), two smaller decks
 * reached by bridges, a balcony towards the storm, and the listening deck that joins the
 * port's disc on its west. The kerbs, the cloud bands far below and the Red Storm are the
 * pack's.
 *
 * The decks are cool slate under a butterscotch sky: tan plating on tan cloud was one colour
 * from the pad, and on the map every deck read as the same disc.
 *
 * A fall off a deck is over in under two seconds at this weight; the rover is put back where
 * it last stood safely.
 */
import type { PlatformGroundDef, PlatformShape } from '../../contract/ground';
import { CENTERS } from '../layout';
import { RADIO_DECK } from './places';

const [CX, CZ] = CENTERS.jupiter;

export const SHAPES: readonly PlatformShape[] = [
  { kind: 'disc', id: 'main-deck', center: [CX, CZ], radius: 44, color: '#4c5d78' },
  { kind: 'disc', id: 'east-deck', center: [CX + 105, CZ - 20], radius: 20, color: '#5b6880' },
  { kind: 'disc', id: 'west-deck', center: [CX - 100, CZ - 35], radius: 18, color: '#536a7c' },
  // The end of the Eye Balcony.
  { kind: 'disc', id: 'eye', center: [CX, CZ - 116], radius: 12, color: '#5f6386' },
  // The listening deck (the storm radio): it overlaps the port's disc, so the two are one floor.
  { kind: 'disc', id: 'radio-deck', center: RADIO_DECK.center, radius: RADIO_DECK.radius, color: '#56607e' },
];

export const GROUND: PlatformGroundDef = {
  surface: 'platforms',
  shapes: SHAPES,
  thickness: 1.2,
  ground: {
    // Deck plating. The port's disc is this mixed towards `road`.
    ground: '#536380',
    groundDark: '#38445a',
    groundLight: '#8794ae',
    crater: '#333d50',
    // Bridges and the balcony: paler, so a strip reads as the way across.
    road: '#7f8ca6',
    // Ballast stone, hauled up from nowhere anyone has seen.
    rock: '#8a7460',
    rockDark: '#5e4c3c',
    peak: '#e0d4bc',
    // The sky's horizon: butterscotch haze.
    horizon: '#d8bc8c',
  },
  dust: '#d8c4a0',
  fallY: -30,
  recall: 'last-safe',
};
