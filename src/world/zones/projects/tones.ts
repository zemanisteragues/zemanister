import { PALETTE } from '../../../config';

/** The kit's colour roles (props.ts paints from the same ones), so local builds match it. */
export const C = {
  hull: PALETTE.hull,
  shade: PALETTE.hullShade,
  trim: PALETTE.trim,
  trimLight: PALETTE.trimLight,
  glass: PALETTE.glass,
  foil: PALETTE.foil,
  orange: PALETTE.accent,
  teal: PALETTE.accent2,
  yellow: PALETTE.accent3,
  floor: PALETTE.groundDark,
  dust: PALETTE.groundLight,
  ink: PALETTE.uiInk,
  night: PALETTE.uiBg,
} as const;
