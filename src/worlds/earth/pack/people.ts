/**
 * Who is on Earth: the Holiday-makers, and the sheep.
 *
 * Earth has no people of its own. Everyone on the beach has come from somewhere else for the
 * sun, one or two from each of the other ten worlds, and each has packed for it: a visor, a
 * swim ring, a camera, a garland, a snorkel. They are drawn here from scratch (none is the
 * model its own world uses): what tells where one is from is its build, not its outfit.
 *
 * The sheep are the island's own and belong to the Round-up (pack/flock.ts moves them).
 */
import type { Sculpt } from '../../../world/props';
import type { PartKit, SpeciesDef } from '../../../world/life';

const STRAW = '#f0d890';
const SHADES = '#1d1b2c';
const TAU = Math.PI * 2;

/** Dark glasses across the eyes: one bar, a little wider than the face. */
function shades(paint: Sculpt, kit: PartKit, at: number, depth = 1): void {
  const r = kit.radiusAt(at);
  paint.box(r * 1.7, kit.h * 0.085, kit.h * 0.05, SHADES, { p: [0, kit.h * at, -r * depth * (kit.d / kit.w) * 0.97] });
}

/** A swim ring round the middle, with four patches of a second colour. */
function swimRing(paint: Sculpt, kit: PartKit, at: number, a: string, b: string): void {
  const r = kit.radiusAt(at) * 1.12;
  const tube = kit.h * 0.085;
  const deep = kit.d / kit.w;
  paint.torus(r, tube, 5, 8, a, { p: [0, kit.h * at, 0], r: [Math.PI / 2, 0, 0], s: [1, deep, 1] });
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * TAU + 0.4;
    paint.ball(tube * 1.1, 5, 3, b, { p: [Math.sin(angle) * r, kit.h * at, Math.cos(angle) * r * deep] });
  }
}

/** From Mercury: a small polished body on two stilts, under a mirror it carries as its own shade. */
const GLINT: SpeciesDef = {
  id: 'earth:glint',
  name: 'Holiday-makers',
  size: 0.6,
  body: { shape: 'capsule', width: 0.74, patch: 0.4 },
  colors: { skin: '#d6dde6', belly: '#f2f5f9', accent: '#ff9d4a', limb: '#4a4640' },
  eyes: { count: 2, size: 0.12, height: 0.7 },
  limbs: { kind: 'legs', count: 2, length: 0.78, width: 0.05, splay: 0.08 },
  ornament: { kind: 'none' },
  gait: { kind: 'waddle', speed: 1.7 },
  manner: { react: 'wave' },
  extra(paint, _glow, kit) {
    const { h, w } = kit;
    shades(paint, kit, 0.7);
    // The mirror: a tilted disc on a stem behind the head.
    paint.beam([0, h * 0.8, w * 0.3], [0, h * 1.5, w * 0.36], h * 0.05, h * 0.05, '#4a4640');
    paint.cyl(w * 0.95, w * 0.95, h * 0.04, 8, '#f4f8fc', { p: [0, h * 1.52, w * 0.1], r: [0.32, 0, 0] });
    paint.cyl(w * 0.99, w * 0.99, h * 0.03, 8, '#ff9d4a', { p: [0, h * 1.5, w * 0.11], r: [0.32, 0, 0] });
  },
};

/** From Venus: a balloon of a body that hangs just off the sand, in a swim ring, under a paper umbrella. */
const FLOATER: SpeciesDef = {
  id: 'earth:floater',
  name: 'Holiday-makers',
  size: 0.95,
  body: { shape: 'bell', width: 0.95 },
  colors: { skin: '#f6cf9a', accent: '#e8552c', limb: '#b8733c' },
  eyes: { count: 2, size: 0.1, height: 0.56, spread: 0.38 },
  limbs: { kind: 'tentacles', count: 4, length: 0.5, width: 0.07 },
  ornament: { kind: 'none' },
  gait: { kind: 'drift', hover: 0.85, speed: 0.7 },
  manner: { react: 'bob' },
  extra(paint, _glow, kit) {
    const { h } = kit;
    swimRing(paint, kit, 0.3, '#ffffff', '#e8552c');
    // A paper umbrella stuck in the crown.
    paint.box(h * 0.025, h * 0.34, h * 0.025, '#8a5a34', { p: [h * 0.06, h * 1.12, 0], r: [0, 0, -0.3] });
    paint.cyl(0.01, h * 0.26, h * 0.1, 7, '#ff7aa8', { p: [h * 0.11, h * 1.3, 0], r: [0, 0, -0.3] });
  },
};

/** From the Moon: round, shy and pale, with a knotted handkerchief on its head and a camera on its front. */
const DUSTER: SpeciesDef = {
  id: 'earth:duster',
  name: 'Holiday-makers',
  size: 0.74,
  body: { shape: 'blob', width: 1.0, patch: 0.5 },
  colors: { skin: '#bdb4dc', belly: '#e4def4', accent: '#5a5488', limb: '#6f6996' },
  eyes: { count: 2, size: 0.13, height: 0.66, spread: 0.4 },
  limbs: { kind: 'legs', count: 2, length: 0.18, width: 0.12, splay: 0.16 },
  ornament: { kind: 'none' },
  gait: { kind: 'hop', hop: 0.22, speed: 1 },
  manner: { react: 'bob', notice: 24 },
  extra(paint, _glow, kit) {
    const { h, w } = kit;
    // The handkerchief: a square of cloth with a knot at each corner.
    paint.box(w * 0.62, h * 0.04, w * 0.62, '#ffffff', { p: [0, h * 1.0, 0], r: [0, 0.3, 0] });
    for (let i = 0; i < 4; i++) {
      const a = 0.3 + Math.PI / 4 + (i * TAU) / 4;
      paint.ball(h * 0.05, 5, 3, '#ffffff', { p: [Math.sin(a) * w * 0.44, h * 0.99, Math.cos(a) * w * 0.44] });
    }
    // The camera, and its strap.
    const front = -kit.radiusAt(0.34);
    paint.box(h * 0.26, h * 0.17, h * 0.1, '#2a2742', { p: [0, h * 0.34, front * 1.02] });
    paint.cyl(h * 0.06, h * 0.06, h * 0.08, 6, '#8fd0ff', { p: [0, h * 0.34, front * 1.02 - h * 0.08], r: [Math.PI / 2, 0, 0] });
    paint.torus(kit.radiusAt(0.56) * 1.01, h * 0.018, 3, 8, '#2a2742', { p: [0, h * 0.5, 0], r: [1.15, 0, 0] });
  },
};

/** From Mars: tall and narrow, gliding, in a garland of flowers with a towel over one shoulder. */
const STRIDER: SpeciesDef = {
  id: 'earth:strider',
  name: 'Holiday-makers',
  size: 1.9,
  body: { shape: 'segmented', segments: 3, width: 0.36, patch: 0 },
  colors: { skin: '#c9603a', accent: '#f4e3c0', limb: '#7a3220', pupil: '#2a1810' },
  eyes: { count: 2, size: 0.04, height: 0.88, spread: 0.34 },
  limbs: { kind: 'none' },
  ornament: { kind: 'scarf', size: 0.9, trail: 0.7 },
  gait: { kind: 'glide', hover: 0.06, speed: 0.9 },
  manner: { react: 'wave' },
  extra(paint, _glow, kit) {
    const { h } = kit;
    const r = kit.radiusAt(0.7) * 1.25;
    const petals = ['#ff7aa8', '#ffd166', '#ffffff', '#b48cff', '#ff9a62', '#7fe6dc'];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU;
      paint.ball(h * 0.035, 5, 3, petals[i % petals.length], { p: [Math.sin(a) * r, h * 0.66 + Math.cos(a) * h * 0.02, Math.cos(a) * r] });
    }
  },
};

/** From Jupiter: squat and very wide, in a striped bathing suit, a mask and a snorkel. */
const PADDLER: SpeciesDef = {
  id: 'earth:paddler',
  name: 'Holiday-makers',
  size: 0.9,
  body: { shape: 'capsule', width: 1.22, depth: 1.05, patch: 0 },
  colors: { skin: '#d9903f', accent: '#2f6fb0', limb: '#8a5a2a', eye: '#fff1d0' },
  eyes: { count: 2, size: 0.08, height: 0.68, spread: 0.26 },
  limbs: { kind: 'legs', count: 2, length: 0.22, width: 0.18, splay: 0.26 },
  ornament: { kind: 'none' },
  gait: { kind: 'waddle', speed: 0.7 },
  manner: { react: 'wave' },
  extra(paint, _glow, kit) {
    const { h, w, d } = kit;
    // The suit: three hoops.
    for (const [t, color] of [[0.16, '#2f6fb0'], [0.3, '#ffffff'], [0.44, '#2f6fb0']] as const) {
      paint.torus(kit.radiusAt(t) * 1.0, h * 0.07, 4, 8, color, { p: [0, h * t, 0], r: [Math.PI / 2, 0, 0], s: [1, d / w, 1] });
    }
    // The mask over both eyes, and the snorkel up one side.
    const front = -kit.radiusAt(0.68) * (d / w);
    paint.box(w * 0.5, h * 0.2, h * 0.06, '#24405a', { p: [0, h * 0.68, front * 0.9] });
    paint.box(w * 0.56, h * 0.05, h * 0.08, '#ffd166', { p: [0, h * 0.8, front * 0.88] });
    paint.beam([w * 0.36, h * 0.6, front * 0.6], [w * 0.4, h * 1.22, front * 0.3], h * 0.05, h * 0.05, '#ffd166');
    paint.box(h * 0.07, h * 0.08, h * 0.07, '#e8552c', { p: [w * 0.4, h * 1.25, front * 0.3] });
  },
};

/** From Saturn: slim and long-legged, with a brim that is a ring floating round its head, and an ice cream. */
const RINGLET: SpeciesDef = {
  id: 'earth:ringlet',
  name: 'Holiday-makers',
  size: 1.15,
  body: { shape: 'capsule', width: 0.36, patch: 0.5 },
  colors: { skin: '#46689c', belly: '#a8c6ec', accent: '#f2c060', limb: '#2e4670' },
  eyes: { count: 2, size: 0.065, height: 0.82, spread: 0.46 },
  limbs: { kind: 'legs', count: 2, length: 0.56, width: 0.07, splay: 0.07 },
  ornament: { kind: 'none' },
  gait: { kind: 'waddle', speed: 1.5 },
  manner: { react: 'wave' },
  extra(paint, _glow, kit) {
    const { h, w } = kit;
    paint.torus(w * 1.25, h * 0.022, 3, 10, '#f2c060', { p: [0, h * 0.96, 0], r: [Math.PI / 2 - 0.22, 0, 0.12], s: [1, 1, 0.5] });
    paint.torus(w * 0.95, h * 0.03, 3, 10, '#ffe7a8', { p: [0, h * 0.96, 0], r: [Math.PI / 2 - 0.22, 0, 0.12], s: [1, 1, 0.5] });
    // The ice cream, held out to one side.
    paint.beam([w * 0.42, h * 0.5, 0], [w * 0.9, h * 0.6, -w * 0.5], h * 0.04, h * 0.04, '#2e4670');
    paint.cyl(h * 0.06, 0.005, h * 0.16, 5, '#d9a05a', { p: [w * 0.92, h * 0.66, -w * 0.52] });
    paint.ball(h * 0.07, 6, 4, '#ff9ec4', { p: [w * 0.92, h * 0.77, -w * 0.52] });
  },
};

/** From Uranus: low, wide and sideways on six legs, with a bucket on its back and a spade in one claw. */
const SCUTTLE: SpeciesDef = {
  id: 'earth:scuttle',
  name: 'Holiday-makers',
  size: 0.5,
  body: { shape: 'disc', width: 1.8, depth: 1.3, patch: 0 },
  colors: { skin: '#2f7884', belly: '#c4ebe6', accent: '#8ff0e4', limb: '#215560' },
  eyes: { count: 2, size: 0.16, stalks: 0.6, height: 0.8, spread: 0.5 },
  limbs: { kind: 'legs', count: 6, length: 0.4, width: 0.06, splay: 0.6 },
  ornament: { kind: 'none' },
  gait: { kind: 'waddle', speed: 1.4, sideways: true },
  manner: { react: 'wave' },
  extra(paint, _glow, kit) {
    const { h, w, d } = kit;
    // The bucket, upside down on the shell as a hat.
    paint.cyl(h * 0.34, h * 0.44, h * 0.5, 7, '#e8552c', { p: [0, h * 1.2, d * 0.1] });
    paint.torus(h * 0.45, h * 0.035, 3, 7, '#ffd166', { p: [0, h * 0.97, d * 0.1], r: [Math.PI / 2, 0, 0] });
    // One claw, holding the spade upright.
    paint.beam([w * 0.36, h * 0.45, -d * 0.3], [w * 0.44, h * 0.6, -d * 0.7], h * 0.16, h * 0.16, '#215560');
    paint.box(h * 0.07, h * 1.0, h * 0.07, '#ffd166', { p: [w * 0.45, h * 0.95, -d * 0.74] });
    paint.box(h * 0.36, h * 0.4, h * 0.05, '#e8552c', { p: [w * 0.45, h * 1.55, -d * 0.74] });
  },
};

/** From Neptune: a light body between two sails, skimming low, trailing a ribbon. */
const SKIMMER: SpeciesDef = {
  id: 'earth:skimmer',
  name: 'Holiday-makers',
  size: 0.72,
  body: { shape: 'capsule', width: 0.5, patch: 0.55 },
  colors: { skin: '#eef2ff', belly: '#c8dcff', accent: '#ffcf70', limb: '#3f5c84' },
  eyes: { count: 2, size: 0.1, height: 0.72 },
  limbs: { kind: 'wings', length: 0.95, width: 0.7 },
  ornament: { kind: 'none' },
  gait: { kind: 'glide', hover: 0.55, speed: 1.3 },
  manner: { react: 'wave' },
  extra(paint, _glow, kit) {
    const { h } = kit;
    shades(paint, kit, 0.72, 0.98);
    // A sun visor, and the ribbon behind.
    paint.cyl(kit.radiusAt(0.9) * 1.9, kit.radiusAt(0.9) * 1.9, h * 0.03, 7, '#ff7a5c', { p: [0, h * 0.88, -h * 0.16], s: [1, 1, 0.7] });
    paint.box(h * 0.07, h * 0.035, h * 0.8, '#ffcf70', { p: [0, h * 0.3, h * 0.55], r: [0.3, 0, 0] });
  },
};

/** From Pluto: the smallest, round and slow, under a hat far too big for it, with an ice lolly. */
const NIPPER: SpeciesDef = {
  id: 'earth:nipper',
  name: 'Holiday-makers',
  size: 0.56,
  body: { shape: 'blob', width: 0.96, patch: 0.5 },
  colors: { skin: '#d3e2f3', belly: '#f5f9fd', accent: '#7fa6c8', limb: '#6488ac' },
  eyes: { count: 2, size: 0.12, height: 0.6 },
  limbs: { kind: 'legs', count: 2, length: 0.13, width: 0.12 },
  ornament: { kind: 'none' },
  gait: { kind: 'hop', hop: 0.5, speed: 0.8 },
  manner: { react: 'bob' },
  extra(paint, _glow, kit) {
    const { h, w } = kit;
    paint.cyl(w * 0.62, w * 1.05, h * 0.05, 8, STRAW, { p: [0, h * 0.93, 0], r: [0.12, 0, 0] });
    paint.cyl(w * 0.36, w * 0.46, h * 0.36, 8, STRAW, { p: [0, h * 1.1, 0], r: [0.12, 0, 0] });
    paint.cyl(w * 0.47, w * 0.47, h * 0.09, 8, '#3f8fd0', { p: [0, h * 0.99, 0], r: [0.12, 0, 0] });
    // The lolly.
    paint.box(h * 0.035, h * 0.3, h * 0.035, '#e0c9a0', { p: [-w * 0.56, h * 0.42, -w * 0.2] });
    paint.box(h * 0.16, h * 0.26, h * 0.08, '#ff5a7a', { p: [-w * 0.56, h * 0.66, -w * 0.2] });
  },
};

/** From the black hole: a tall still figure of light, here in dark glasses, a ring of light round its foot. */
const SHIMMER: SpeciesDef = {
  id: 'earth:shimmer',
  name: 'Holiday-makers',
  size: 2.0,
  body: { shape: 'bell', width: 0.42 },
  colors: { skin: '#fff0d6', accent: '#ff9a3d', glow: '#ffbe76', limb: '#c9a070' },
  eyes: { count: 0 },
  limbs: { kind: 'none' },
  ornament: { kind: 'none' },
  gait: { kind: 'glide', hover: 0.2, speed: 0.6 },
  manner: { react: 'wave', notice: 28 },
  extra(paint, glow, kit) {
    const { h, w } = kit;
    paint.box(w * 0.62, h * 0.045, h * 0.03, SHADES, { p: [0, h * 0.84, -kit.radiusAt(0.84) * 0.98] });
    glow.torus(w * 0.72, h * 0.012, 4, 10, '#ffbe76', { p: [0, h * 0.03, 0], r: [Math.PI / 2, 0, 0] });
    glow.torus(w * 0.4, h * 0.01, 4, 8, '#ffbe76', { p: [0, h * 1.06, 0], r: [Math.PI / 2, 0, 0] });
  },
};

/**
 * Everyone on holiday, outward from the sun. The first ones are who is here on every
 * quality tier; the list is cut from the end as detail falls (each people is a draw call).
 */
const VISITORS: readonly SpeciesDef[] = [DUSTER, PADDLER, SCUTTLE, GLINT, FLOATER, RINGLET, STRIDER, NIPPER, SKIMMER, SHIMMER];

/** The peoples on the island at this level of detail. */
export function visitors(detail: number): readonly SpeciesDef[] {
  return VISITORS.slice(0, detail >= 0.9 ? 10 : detail >= 0.6 ? 8 : 6);
}

/**
 * A sheep: a woolly oval on four dark legs, with a dark face that looks where it walks. Its
 * head goes down to graze when the flock puts it in the `tend` attitude.
 */
export const SHEEP: SpeciesDef = {
  id: 'earth:sheep',
  name: 'Sheep',
  size: 0.7,
  body: { shape: 'blob', width: 1.0, depth: 1.5, patch: 0 },
  colors: { skin: '#f3efe4', accent: '#3a3230', limb: '#3a3230', belly: '#ffffff' },
  eyes: { count: 0 },
  limbs: { kind: 'legs', count: 4, length: 0.3, width: 0.09, splay: 0.05 },
  ornament: { kind: 'none' },
  gait: { kind: 'waddle', speed: 1.1 },
  manner: { react: 'still' },
  extra(paint, _glow, kit) {
    const { h, w, d } = kit;
    const wool = '#f3efe4';
    const shadeWool = '#ddd6c6';
    const face = '#3a3230';
    // Tufts, so the fleece is not an egg.
    const tufts: readonly (readonly [number, number, number, number])[] = [
      [0, 0.92, -0.16, 0.3],
      [0.22, 0.84, 0.1, 0.27],
      [-0.22, 0.84, 0.12, 0.27],
      [0, 0.86, 0.34, 0.29],
      [0.3, 0.6, -0.2, 0.24],
      [-0.3, 0.6, -0.2, 0.24],
      [0.32, 0.56, 0.24, 0.25],
      [-0.32, 0.56, 0.24, 0.25],
    ];
    tufts.forEach(([x, y, z, r], i) => paint.ball(h * r, 6, 4, i % 3 === 0 ? shadeWool : wool, { p: [x * w, y * h, z * d] }));
    // The head, low and forward, with ears and two bright eyes.
    const hz = -d * 0.56;
    const hy = h * 0.74;
    paint.ball(1, 6, 4, face, { p: [0, hy, hz], s: [h * 0.2, h * 0.21, h * 0.3], r: [0.35, 0, 0] });
    paint.ball(h * 0.2, 6, 3, wool, { p: [0, hy + h * 0.17, hz + h * 0.13] });
    for (const side of [-1, 1]) {
      paint.box(h * 0.2, h * 0.05, h * 0.1, face, { p: [side * h * 0.26, hy + h * 0.07, hz + h * 0.08], r: [0, 0, side * -0.35] });
      paint.ball(h * 0.04, 5, 3, '#fff6e0', { p: [side * h * 0.13, hy + h * 0.06, hz - h * 0.2] });
    }
    // The tail.
    paint.ball(h * 0.12, 5, 3, wool, { p: [0, h * 0.52, d * 0.52] });
  },
};
