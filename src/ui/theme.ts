import { FONTS, PALETTE } from '../config';

/**
 * The palette as CSS custom properties. index.html carries a static copy so the loading
 * screen can paint before this module runs; these override it so config.ts stays the source.
 */
const TOKENS: Record<string, string> = {
  '--sky': PALETTE.skyTop,
  '--sky-mid': PALETTE.skyMid,
  '--sky-horizon': PALETTE.skyHorizon,
  '--bg': PALETTE.uiBg,
  '--ink': PALETTE.uiInk,
  '--muted': PALETTE.uiMuted,
  '--accent': PALETTE.accent,
  '--accent-2': PALETTE.accent2,
  '--accent-3': PALETTE.accent3,
  '--accent-4': PALETTE.accent4,
  '--danger': PALETTE.danger,
  '--good': PALETTE.turf,
  '--hull': PALETTE.hull,
  '--trim': PALETTE.trim,
  '--font-display': FONTS.display,
  '--font-mono': FONTS.mono,
};

export function applyTheme(): void {
  const style = document.documentElement.style;
  for (const name in TOKENS) style.setProperty(name, TOKENS[name]);
}
