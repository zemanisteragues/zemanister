/**
 * The single source of truth for colour. Hex strings so they work in CSS, canvas and three.
 *
 * A leaf module (it imports nothing) so the world data can use it; config re-exports it, and
 * that is where everything else should keep importing it from.
 */
export const PALETTE = {
  // Sky
  skyTop: '#04061a',
  skyMid: '#12113a',
  skyHorizon: '#3a2a66',
  sunGlow: '#ff9a62',
  // Regolith
  ground: '#9a94b8',
  groundDark: '#6b6690',
  groundLight: '#bdb7d6',
  crater: '#57537a',
  road: '#cbc5e0',
  rock: '#7d789e',
  rockDark: '#57537a',
  // Structures
  hull: '#f1eef9',
  hullShade: '#cfcae3',
  trim: '#2a2742',
  trimLight: '#4a4670',
  glass: '#9fe8ff',
  foil: '#e8b34b',
  // Accents
  accent: '#ff7a3d', // signal orange — primary
  accent2: '#35e0cf', // hologram teal
  accent3: '#ffd166', // warm lamp yellow
  accent4: '#b48cff', // violet
  danger: '#ff4d6d',
  // Activity places
  turf: '#6fdc8c', // stadium green
  water: '#5fc8ff', // lake blue
  race: '#ff5fa2', // circuit pink
  // Mars
  rust: '#c4623a', // the red ground, for markers and the map
  sand: '#e6b98a', // pale dune sand
  // UI
  uiBg: '#0a0b1e',
  uiPanel: '#14153099',
  uiInk: '#f3f1fb',
  uiMuted: '#a8a4c6',
} as const;

export type PaletteKey = keyof typeof PALETTE;
