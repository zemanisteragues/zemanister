/**
 * The peoples of the worlds, one for every world but Earth, from the briefs: each a few lines of parameters, as
 * starting points for the worlds' builders (copy one into your pack and change it, or use it
 * as it is). Colours are taken from each world's own palette, chosen to stand out from its
 * ground.
 *
 * Earth has no people of its own: its Holiday-makers are the others on a visit, in sun hats
 * (`holidayMaker`).
 */
import type { WorldId } from '../../../types';
import type { SpeciesDef } from './species';

/** Mercury. Small mirror-plated beings on stilts who keep ahead of the dawn. */
export const SUNCHASER: SpeciesDef = {
  id: 'mercury:sunchaser',
  name: 'Sunchasers',
  size: 0.56,
  body: { shape: 'blob', width: 1.05, patch: 0.4 },
  colors: { skin: '#cdd5df', belly: '#eef2f7', accent: '#ffb057', limb: '#3c3833', glow: '#ffb057' },
  eyes: { count: 2, size: 0.13, height: 0.66, glow: true },
  limbs: { kind: 'legs', count: 2, length: 0.95, width: 0.055, splay: 0.1 },
  ornament: { kind: 'none' },
  gait: { kind: 'waddle', speed: 2 },
  manner: { react: 'bob' },
  // Three folded mirrors fanned out on the back.
  extra(paint, _glow, { h, w, d }) {
    for (const k of [-1, 0, 1]) {
      paint.box(w * 0.46, h * 0.86, h * 0.035, '#f2f6fb', { p: [k * w * 0.3, h * (0.86 - Math.abs(k) * 0.08), d * 0.42], r: [-0.42, k * 0.5, k * 0.16] });
      paint.box(w * 0.5, h * 0.07, h * 0.05, '#ffb057', { p: [k * w * 0.3, h * (0.44 - Math.abs(k) * 0.08), d * 0.24], r: [-0.42, k * 0.5, k * 0.16] });
    }
  },
};

/** Venus. Balloon-bodied beings floating on tethers above the basalt. */
export const DRIFTER: SpeciesDef = {
  id: 'venus:drifter',
  name: 'Drifters',
  size: 1.05,
  body: { shape: 'blob', width: 0.9, patch: 0 },
  colors: { skin: '#f2d6a2', accent: '#ff7a2e', limb: '#4a3a34', belly: '#ffb36a' },
  eyes: { count: 2, size: 0.11, height: 0.5, spread: 0.36 },
  limbs: { kind: 'tether', length: 1.5 },
  ornament: { kind: 'none' },
  gait: { kind: 'drift', hover: 1.5, speed: 0.8 },
  manner: { react: 'bob' },
  // The balloon's bands, and the knot it is tied off with.
  extra(paint, _glow, { h, radiusAt }) {
    for (const t of [0.3, 0.74]) paint.torus(radiusAt(t) * 1.01, h * 0.035, 4, 8, '#ff7a2e', { p: [0, h * t, 0], r: [Math.PI / 2, 0, 0] });
    paint.cyl(h * 0.09, h * 0.03, h * 0.12, 5, '#c85a1e', { p: [0, -h * 0.03, 0] });
  },
};

/** The Moon. Shy round dust-coloured beings that pop out of small domed burrows. */
export const BURROWER: SpeciesDef = {
  id: 'moon:burrower',
  name: 'Burrowers',
  size: 0.78,
  body: { shape: 'blob', width: 1.02, patch: 0.52 },
  colors: { skin: '#b7afd4', belly: '#dcd6ee', accent: '#35e0cf', limb: '#6b6690', glow: '#35e0cf' },
  eyes: { count: 2, size: 0.14, height: 0.64, spread: 0.4 },
  limbs: { kind: 'legs', count: 2, length: 0.2, width: 0.11, splay: 0.14 },
  // A lamp on a stalk, as miners carry: it is what shows of them from across the plain.
  ornament: { kind: 'antenna', size: 0.34, glow: true, sway: 0.7 },
  gait: { kind: 'waddle', speed: 1.1 },
  manner: { react: 'duck', notice: 26 },
};

/** The Wheel. Round amber beings with a fin either side and a crest, who roll wherever they go, with the turn mostly, and stop to watch the stars go by. */
export const TURNER: SpeciesDef = {
  id: 'wheel:turner',
  name: 'Turners',
  size: 0.8,
  body: { shape: 'blob', patch: 0.45 },
  colors: { skin: '#f2c25c', belly: '#fff0c8', accent: '#e9ecef', limb: '#c98a3a' },
  eyes: { count: 1, size: 0.2 },
  limbs: { kind: 'fins' },
  ornament: { kind: 'crest' },
  gait: { kind: 'roll', speed: 1.6 },
  manner: { react: 'bob' },
};

/** Mars. Tall thin cloaked beings who stack cairn towers and tend dry stone channels. */
export const CANAL_FOLK: SpeciesDef = {
  id: 'mars:canal-folk',
  name: 'Canal folk',
  size: 1.95,
  body: { shape: 'cone', width: 0.4, patch: 0 },
  colors: { skin: '#ecd7b4', accent: '#8a2f1f', limb: '#6b3a2a', glow: '#ffd166', pupil: '#3a2018' },
  eyes: { count: 2, size: 0.035, height: 0.855, spread: 0.3 },
  limbs: { kind: 'none' },
  ornament: { kind: 'scarf', size: 1.0 },
  gait: { kind: 'glide', hover: 0.05, speed: 0.9 },
  manner: { react: 'wave' },
  // The hem of the cloak.
  extra(paint, _glow, { h, radiusAt }) {
    paint.torus(radiusAt(0.03) * 1.02, h * 0.016, 4, 8, '#8a2f1f', { p: [0, h * 0.03, 0], r: [Math.PI / 2, 0, 0] });
  },
};

/** Jupiter. Squat, wide beings in round diving suits who waddle: everything is heavy. */
export const GASFARER: SpeciesDef = {
  id: 'jupiter:gasfarer',
  name: 'Gasfarers',
  size: 0.92,
  body: { shape: 'capsule', width: 1.2, depth: 1.05, patch: 0 },
  colors: { skin: '#d98a3a', accent: '#5a4630', limb: '#8a5a2a', eye: '#fff1d0', pupil: '#2a2742', glow: '#ffe2a8' },
  // Whoever is inside looks out of the suit's one round window with both eyes.
  eyes: { count: 2, size: 0.085, height: 0.6, spread: 0.21 },
  limbs: { kind: 'legs', count: 2, length: 0.24, width: 0.17, splay: 0.24 },
  ornament: { kind: 'antenna', size: 0.2, glow: true, sway: 0.25 },
  gait: { kind: 'waddle', speed: 0.7 },
  manner: { react: 'wave' },
  extra(paint, _glow, { h, w, d, radiusAt }) {
    // The window's dark glass and its rim, the collar and the air tank on the back.
    const front = -radiusAt(0.6) * (d / w);
    paint.cyl(h * 0.25, h * 0.25, h * 0.03, 8, '#24405a', { p: [0, h * 0.6, front * 0.975], r: [Math.PI / 2, 0, 0] });
    paint.torus(h * 0.27, h * 0.045, 4, 8, '#5a4630', { p: [0, h * 0.6, front * 0.96] });
    paint.torus(radiusAt(0.86) * 1.04, h * 0.05, 4, 8, '#f0c070', { p: [0, h * 0.86, 0], r: [Math.PI / 2, 0, 0], s: [1, d / w, 1] });
    paint.cyl(h * 0.16, h * 0.16, h * 0.5, 6, '#f0c070', { p: [0, h * 0.5, d * 0.5] });
    paint.box(w * 0.7, h * 0.08, h * 0.08, '#5a4630', { p: [0, h * 0.3, -radiusAt(0.3) * (d / w) * 0.96] });
  },
};

/** Saturn. Slender beings who skate the ice with long brooms, sweeping ring dust. */
export const RINGKEEPER: SpeciesDef = {
  id: 'saturn:ringkeeper',
  name: 'Ringkeepers',
  size: 1.2,
  body: { shape: 'capsule', width: 0.36, patch: 0.5 },
  colors: { skin: '#3f5f8f', belly: '#9fc0e8', accent: '#f2c060', limb: '#2c4266' },
  eyes: { count: 2, size: 0.06, height: 0.82, spread: 0.45 },
  limbs: { kind: 'legs', count: 2, length: 0.55, width: 0.07, splay: 0.08 },
  // The broom: held at the side, its head on the ice ahead.
  ornament: {
    kind: 'custom',
    sway: 0.5,
    mount: [0.26, 0.62, -0.05],
    build(paint, _glow, { h }) {
      paint.beam([0, h * 0.42, h * 0.12], [0, -1.05, -h * 0.5], 0.04, 0.04, '#6b5a3a');
      paint.box(h * 0.36, 0.14, 0.09, '#f2c060', { p: [0, -1.08, -h * 0.52], r: [0.5, 0, 0] });
    },
  },
  // Gliding with legs that keep swinging: long skating strokes.
  gait: { kind: 'glide', hover: 0, speed: 2.2 },
  manner: { react: 'wave' },
  extra(paint, _glow, { h, radiusAt }) {
    // A woollen cap.
    paint.cyl(h * 0.04, radiusAt(0.94) * 1.5, h * 0.13, 6, '#f2c060', { p: [0, h * 1.01, 0] });
  },
};

/** Uranus. Crab-like beings who only walk sideways. */
export const SIDLER: SpeciesDef = {
  id: 'uranus:sidler',
  name: 'Sidlers',
  size: 0.46,
  body: { shape: 'disc', width: 1.9, depth: 1.35, patch: 0 },
  colors: { skin: '#2d6f7a', belly: '#bfe6e2', accent: '#7fe6dc', limb: '#1f4f58', glow: '#b8fff4' },
  eyes: { count: 2, size: 0.17, stalks: 0.62, height: 0.8, spread: 0.5, glow: true },
  limbs: { kind: 'legs', count: 6, length: 0.42, width: 0.06, splay: 0.62 },
  ornament: { kind: 'none' },
  gait: { kind: 'waddle', speed: 1.5, sideways: true },
  manner: { react: 'wave' },
  // Two claws held out in front, and a pale rim round the shell.
  extra(paint, _glow, { h, w, d }) {
    for (const side of [-1, 1]) {
      paint.beam([side * w * 0.36, h * 0.45, -d * 0.3], [side * w * 0.42, h * 0.55, -d * 0.72], h * 0.16, h * 0.16, '#1f4f58');
      paint.box(h * 0.3, h * 0.3, h * 0.42, '#7fe6dc', { p: [side * w * 0.43, h * 0.6, -d * 0.84] });
    }
    paint.torus(w * 0.49, h * 0.07, 4, 8, '#7fe6dc', { p: [0, h * 0.5, 0], r: [Math.PI / 2, 0, 0], s: [1, d / w, 1] });
  },
};

/** Neptune. Light beings with sail wings, tethered to the pier rails and leaning into the wind. */
export const KITEFOLK: SpeciesDef = {
  id: 'neptune:kitefolk',
  name: 'Kitefolk',
  size: 0.8,
  body: { shape: 'capsule', width: 0.52, patch: 0.55 },
  colors: { skin: '#f1f4ff', belly: '#cfe0ff', accent: '#ffd27a', limb: '#3d5a80' },
  eyes: { count: 2, size: 0.1, height: 0.72 },
  limbs: { kind: 'wings', length: 1.05, width: 0.8 },
  // The line that holds it down, with the ring it is clipped to the rail by.
  ornament: {
    kind: 'custom',
    sway: 0.6,
    trail: 0.4,
    mount: [0, 0.02, 0],
    build(paint) {
      paint.box(0.03, 1.3, 0.03, '#3d5a80', { p: [0, -0.65, 0] });
      paint.torus(0.09, 0.025, 4, 6, '#ffd27a', { p: [0, -1.32, 0] });
    },
  },
  gait: { kind: 'drift', hover: 1.35, speed: 1 },
  manner: { react: 'wave' },
  extra(paint, _glow, { h }) {
    // A streamer at the tail.
    paint.box(h * 0.08, h * 0.04, h * 0.7, '#ffd27a', { p: [0, h * 0.28, h * 0.5], r: [0.35, 0, 0] });
  },
};

/** Pluto. Small round beings carrying lanterns who hop in slow motion. */
export const LANTERNKEEPER: SpeciesDef = {
  id: 'pluto:lanternkeeper',
  name: 'Lanternkeepers',
  size: 0.62,
  body: { shape: 'blob', width: 0.98, patch: 0.5 },
  colors: { skin: '#cfe0f2', belly: '#f3f8fd', accent: '#7fa6c8', limb: '#5f84a8', glow: '#ffcf7a' },
  eyes: { count: 2, size: 0.11, height: 0.62 },
  limbs: { kind: 'legs', count: 2, length: 0.14, width: 0.12 },
  ornament: { kind: 'lantern', size: 0.72, glow: true, sway: 0.5 },
  gait: { kind: 'hop', hop: 0.7, speed: 1 },
  manner: { react: 'bob' },
  // A cap with a bobble against the cold.
  extra(paint, _glow, { h, radiusAt }) {
    paint.cyl(h * 0.06, radiusAt(0.88) * 1.08, h * 0.24, 6, '#7fa6c8', { p: [0, h * 1.0, 0] });
    paint.ball(h * 0.08, 5, 3, '#f3f8fd', { p: [0, h * 1.15, 0] });
  },
};

/** The black hole. Tall still figures of light who sit along the Safe Line tending clocks, all facing the hole. */
export const WATCHER: SpeciesDef = {
  id: 'blackhole:watcher',
  name: 'Watchers',
  size: 2.1,
  body: { shape: 'segmented', segments: 4, width: 0.34, patch: 0 },
  colors: { skin: '#fff0d8', accent: '#ff9a3d', glow: '#ffb86a', limb: '#c9a070' },
  eyes: { count: 1, size: 0.045, height: 0.9, glow: true },
  limbs: { kind: 'none' },
  ornament: { kind: 'none' },
  gait: { kind: 'glide', hover: 0.18, speed: 0.6 },
  manner: { react: 'still', notice: 30 },
  // A ring of light over the head, and one at the foot.
  extra(_paint, glow, { h, w }) {
    glow.torus(w * 0.62, h * 0.012, 4, 10, '#ffb86a', { p: [0, h * 1.08, 0], r: [Math.PI / 2, 0, 0] });
    glow.torus(w * 0.7, h * 0.01, 4, 10, '#ffb86a', { p: [0, h * 0.02, 0], r: [Math.PI / 2, 0, 0] });
  },
};

/** Ceres. Small pale ushers with a lit page for a badge, who walk visitors between the exhibits. */
export const USHER: SpeciesDef = {
  id: 'ceres:usher',
  name: 'Ushers',
  size: 0.78,
  body: { shape: 'blob', width: 0.86, patch: 0.4 },
  colors: { skin: '#e4ecf6', belly: '#f6fbff', accent: '#3d6fb4', limb: '#7f93b0', glow: '#bfe6ff' },
  eyes: { count: 2, size: 0.1, height: 0.66 },
  limbs: { kind: 'legs', count: 2, length: 0.18, width: 0.11 },
  ornament: { kind: 'none' },
  gait: { kind: 'hop', hop: 0.35, speed: 1.1 },
  manner: { react: 'wave', notice: 22 },
  // A flat scholar's cap, and a lit page worn on the chest.
  extra(paint, glow, { h, radiusAt }) {
    paint.box(h * 0.5, h * 0.035, h * 0.5, '#3d6fb4', { p: [0, h * 1.02, 0], r: [0, Math.PI / 4, 0] });
    paint.cyl(radiusAt(0.9) * 0.9, radiusAt(0.9) * 0.9, h * 0.08, 7, '#3d6fb4', { p: [0, h * 0.97, 0] });
    glow.box(h * 0.2, h * 0.16, 0.02, '#bfe6ff', { p: [0, h * 0.42, -radiusAt(0.42) * 1.02] });
  },
};

/**
 * Anyone on holiday on Earth: the same being in a straw sun hat. Earth's Holiday-makers are
 * one or two of each of the other worlds' peoples, so this is how the Earth pack makes them.
 */
export function holidayMaker(def: SpeciesDef): SpeciesDef {
  return {
    ...def,
    id: `earth:${def.id.replace(':', '-')}`,
    name: 'Holiday-makers',
    manner: { ...def.manner, react: 'wave' },
    extra(paint, glow, kit) {
      def.extra?.(paint, glow, kit);
      const top = kit.h * (def.body.shape === 'disc' ? 0.98 : 1.0);
      const brim = Math.max(kit.radiusAt(0.9) * 2.2, kit.h * 0.2, 0.2);
      paint.cyl(brim * 0.45, brim, kit.h * 0.03 + 0.02, 8, '#f0d890', { p: [0, top, 0] });
      paint.cyl(brim * 0.36, brim * 0.46, brim * 0.42, 8, '#f0d890', { p: [0, top + brim * 0.2, 0] });
      paint.cyl(brim * 0.47, brim * 0.47, brim * 0.1, 8, '#e0503a', { p: [0, top + brim * 0.07, 0] });
    },
  };
}

/** Each world's own people. Earth's are the others on a visit: see `HOLIDAY_MAKERS`. */
export const PEOPLES: Readonly<Record<Exclude<WorldId, 'earth'>, SpeciesDef>> = {
  mercury: SUNCHASER,
  venus: DRIFTER,
  moon: BURROWER,
  wheel: TURNER,
  mars: CANAL_FOLK,
  ceres: USHER,
  jupiter: GASFARER,
  saturn: RINGKEEPER,
  uranus: SIDLER,
  neptune: KITEFOLK,
  pluto: LANTERNKEEPER,
  blackhole: WATCHER,
};

/** Earth's Holiday-makers: other worlds' peoples in a sun hat, outward from the sun. (The Ushers and the Turners keep to their own worlds.) */
export const HOLIDAY_MAKERS: readonly SpeciesDef[] = [SUNCHASER, DRIFTER, BURROWER, CANAL_FOLK, GASFARER, RINGKEEPER, SIDLER, KITEFOLK, LANTERNKEEPER, WATCHER].map(holidayMaker);
