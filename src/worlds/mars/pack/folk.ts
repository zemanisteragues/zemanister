/**
 * The Canal folk: tall thin cloaked beings who stack cairn towers and tend dry stone channels.
 *
 * Mars's own copy of the people (the kit's `CANAL_FOLK` in world/life/beings/peoples.ts is the
 * starting point shared by every world, and Earth's visitor wears that one). Here the cloak is
 * paler and warmer than the ground it is seen against, under a sky that turns everything
 * towards rust, with a red hem, a dark band at the waist and a peaked hood.
 */
import type { SpeciesDef } from '../../../world/life';

/** The colours the village shares with its people: cloak, cloth, and the one warm light. */
export const FOLK_TONES = {
  cloak: '#f1dcb6',
  cloth: '#8a2f1f',
  dark: '#5a2a1e',
  light: '#ffd166',
} as const;

export const CANAL_FOLK: SpeciesDef = {
  id: 'mars:canal-folk',
  name: 'Canal folk',
  size: 1.95,
  body: { shape: 'cone', width: 0.4, patch: 0 },
  colors: { skin: FOLK_TONES.cloak, accent: FOLK_TONES.cloth, limb: FOLK_TONES.dark, glow: FOLK_TONES.light, pupil: '#3a2018' },
  eyes: { count: 2, size: 0.035, height: 0.855, spread: 0.3 },
  limbs: { kind: 'none' },
  ornament: { kind: 'scarf', size: 1.0 },
  gait: { kind: 'glide', hover: 0.05, speed: 0.9 },
  manner: { react: 'wave' },
  extra(paint, _glow, { h, radiusAt }) {
    // The hem of the cloak, and a band at the waist.
    paint.torus(radiusAt(0.03) * 1.02, h * 0.016, 4, 8, FOLK_TONES.cloth, { p: [0, h * 0.03, 0], r: [Math.PI / 2, 0, 0] });
    paint.torus(radiusAt(0.46) * 1.03, h * 0.012, 4, 8, FOLK_TONES.dark, { p: [0, h * 0.46, 0], r: [Math.PI / 2, 0, 0] });
    // The hood: a peaked cowl over the back of the head.
    paint.cyl(h * 0.012, radiusAt(0.87) * 1.16, h * 0.17, 6, FOLK_TONES.cloth, { p: [0, h * 0.965, h * 0.012], r: [-0.16, 0, 0] });
  },
};
