/**
 * The garage's parts catalogue. The garage diagram and the running gear use the same
 * dimensions and colours. Wheels keep their rolling radius, width and vertex count.
 * Spring factors are relative to the current world's rates. The stock row reproduces
 * the rover that rolls out of the hangar on the first visit.
 */
import { PALETTE as P } from '../config';
import type { RoverSetup } from '../types';

export const STANDARD: Readonly<RoverSetup> = {
  wheels: 'classic', suspension: 'balanced', exhaust: 'ion', headlights: 'warm', cabin: 'standard',
};

export const WHEEL_KITS = {
  classic: { spoke: P.trim, width: 0.05, sweep: 0, pad: 0.115, tread: 0.17 },
  vanes: { spoke: P.glass, width: 0.085, sweep: 0.44, pad: 0.078, tread: 0.29 },
  rally: { spoke: P.foil, width: 0.036, sweep: -0.21, pad: 0.155, tread: 0.23 },
};
export const SPRINGS = { balanced: 1, soft: 0.7, firm: 1.6 };
export const HEADLIGHTS = { warm: P.accent3, ice: P.glass, mint: P.accent2 };
export const EXHAUST = {
  ion: { colour: P.accent2, core: P.glass, radius: 0.055 },
  ember: { colour: P.accent, core: P.accent3, radius: 0.085 },
  violet: { colour: P.accent4, core: P.hull, radius: 0.073 },
};
