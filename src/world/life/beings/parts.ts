/**
 * Turns a `SpeciesDef` into geometry: one merged, vertex-coloured body (with its eyes, its
 * patch and whatever of its ornament is rigid), one limb that is drawn once per leg, fin or
 * tentacle, one ornament that swings, and what glows. The meshes are herd.ts's.
 *
 * Everything is sculpted with the kit's `Sculpt`, in metres, front towards -Z. The body's
 * underside is at y = 0 of its own space; `lift` says how high that stands above the ground.
 */
import * as THREE from 'three';
import { Sculpt } from '../../props';
import { SPECIES_LIMITS, type BodyShape, type PartKit, type SpeciesColors, type SpeciesDef } from './species';

const TAU = Math.PI * 2;
const HALF_PI = Math.PI / 2;

type Profile = readonly (readonly [number, number])[];

/** Outlines as [share of half the width, share of the height], from the underside up to the crown. */
const PROFILES: Record<Exclude<BodyShape, 'segmented'>, Profile> = {
  blob: [[0, 0], [0.55, 0.04], [0.9, 0.2], [1, 0.42], [0.94, 0.64], [0.7, 0.86], [0.36, 0.97], [0, 1]],
  capsule: [[0, 0], [0.6, 0.03], [0.92, 0.12], [1, 0.3], [1, 0.68], [0.86, 0.86], [0.5, 0.97], [0, 1]],
  // A cloak that narrows to a neck and carries a round head.
  cone: [[0, 0], [0.9, 0], [1, 0.07], [0.66, 0.46], [0.42, 0.68], [0.36, 0.73], [0.52, 0.79], [0.58, 0.87], [0.44, 0.96], [0, 1]],
  // A dome over a flared rim, hollow-looking from below.
  bell: [[0, 0.2], [0.6, 0.16], [0.92, 0.02], [1, 0.1], [0.96, 0.3], [0.8, 0.62], [0.5, 0.88], [0.2, 0.98], [0, 1]],
  disc: [[0, 0], [0.5, 0.05], [0.92, 0.3], [1, 0.5], [0.9, 0.68], [0.5, 0.9], [0.2, 1], [0, 1]],
};

const DEFAULT_WIDTH: Record<BodyShape, number> = { blob: 0.95, capsule: 0.62, cone: 0.62, bell: 0.92, disc: 1.7, segmented: 0.72 };
const DEFAULT_EYE_HEIGHT: Record<BodyShape, number> = { blob: 0.62, capsule: 0.74, cone: 0.84, bell: 0.52, disc: 0.64, segmented: 0.84 };

const _color = new THREE.Color();
const _white = new THREE.Color('#ffffff');
const _black = new THREE.Color('#000000');

/** `color` moved towards white (amount > 0) or black (amount < 0), as a hex string. */
export function shade(color: string, amount: number): string {
  _color.set(color);
  _color.lerp(amount >= 0 ? _white : _black, Math.min(1, Math.abs(amount)));
  return `#${_color.getHexString()}`;
}

export function resolveColors(def: SpeciesDef): SpeciesColors {
  const c = def.colors;
  return {
    skin: c.skin,
    accent: c.accent,
    belly: c.belly ?? shade(c.skin, 0.3),
    limb: c.limb ?? shade(c.skin, -0.28),
    eye: c.eye ?? '#f6f3ff',
    pupil: c.pupil ?? '#1c1930',
    glow: c.glow ?? c.accent,
  };
}

/** Where one limb hangs and how it swings. */
export interface LimbMount {
  /** Its place and resting attitude in body space. */
  readonly rest: THREE.Matrix4;
  /** The axis of its own it swings about: 0 x (fore and aft), 1 y, 2 z (up and down, or sideways). */
  readonly axis: 0 | 1 | 2;
  /** Where in the stride it is, 0 … 1. */
  readonly phase: number;
  /** Radians at a full stride. */
  readonly amp: number;
  /** How far it streams back when the being moves, radians at full speed. */
  readonly trail: number;
}

export interface BuiltSpecies {
  readonly def: SpeciesDef;
  readonly colors: SpeciesColors;
  /** Painted: body, eyes, patch and every rigid part. */
  readonly body: THREE.BufferGeometry;
  /** Painted: one limb, drawn at each mount. Null for a limbless people, or when merged. */
  readonly limb: THREE.BufferGeometry | null;
  readonly mounts: readonly LimbMount[];
  /** Its limbs are what it walks on (legs, a foot): they move with the stride and stand still when it does. */
  readonly walks: boolean;
  /** Painted: the part that swings on its own. Null when there is none, or when merged. */
  readonly ornament: THREE.BufferGeometry | null;
  readonly ornamentRest: THREE.Matrix4 | null;
  /** How freely the ornament swings (0 … 1) and how far it streams back, radians at full speed. */
  readonly sway: number;
  readonly ornamentTrail: number;
  /** What glows, in the space of the body or of the ornament (`glowOn`). Null when nothing does. */
  readonly glow: THREE.BufferGeometry | null;
  readonly glowOn: 'body' | 'ornament';
  /** Body height, width and depth, metres. */
  readonly h: number;
  readonly w: number;
  readonly d: number;
  /** Height of the body's underside above the ground at rest. */
  readonly lift: number;
  /** Radius of the circle it takes up on the ground, and the height of its crown above the ground. */
  readonly radius: number;
  readonly top: number;
  /**
   * How far anything drawn of it reaches from its upright axis at rest (a claw, a wing tip, a
   * broom held out in front): never less than `radius`. What must not touch it keeps this far.
   */
  readonly girth: number;
  /** Triangles of one individual. */
  readonly triangles: number;
  dispose(): void;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Half-width share of an outline at a height share: the outermost point of it there. */
function profileRadius(profile: Profile, t: number): number {
  let best = 0;
  for (let i = 0; i + 1 < profile.length; i++) {
    const [r0, y0] = profile[i];
    const [r1, y1] = profile[i + 1];
    const lo = Math.min(y0, y1);
    const hi = Math.max(y0, y1);
    if (t < lo || t > hi) continue;
    const k = hi - lo < 1e-6 ? 0 : (t - y0) / (y1 - y0);
    best = Math.max(best, r0 + (r1 - r0) * k);
  }
  return best;
}

interface Segment {
  /** Centre of the ball in body space, its radius, and half its height. */
  y: number;
  z: number;
  r: number;
  ry: number;
}

/** The balls of a segmented body: stacked upward, or trailing behind a head. */
function segmentsOf(def: SpeciesDef, h: number, w: number): Segment[] {
  const count = clamp(Math.round(def.body.segments ?? 3), 2, 5);
  const out: Segment[] = [];
  if (def.body.trail) {
    // The head is as tall as the body; the rest shrink towards the tail and overlap a little.
    let z = 0;
    for (let i = 0; i < count; i++) {
      const r = (h / 2) * (1 - 0.16 * i);
      if (i > 0) z += (r + out[i - 1].r) * 0.8;
      out.push({ y: r, z, r, ry: r });
    }
    const middle = (out[0].z - out[0].r + out[count - 1].z + out[count - 1].r) / 2;
    for (const segment of out) segment.z -= middle;
    return out;
  }
  // Stacked: widest at the bottom, each sunk a quarter of its height into the one below.
  let raw = 0;
  for (let i = 0; i < count; i++) raw += (w / 2) * (1 - 0.15 * i) * (i === 0 ? 2 : 1.5);
  const k = h / raw;
  let top = 0;
  for (let i = 0; i < count; i++) {
    const r = (w / 2) * (1 - 0.15 * i);
    const ry = r * k;
    const y = i === 0 ? ry : top + ry * 0.5;
    out.push({ y, z: 0, r, ry });
    top = y + ry;
  }
  return out;
}

/**
 * Build the geometry of one people. `detail` is `ctx.quality.settings.detail`. `merged` bakes
 * limbs and ornament into the body at rest: one draw call for a people of which only one or
 * two visit (they still bob, hop and turn; their limbs do not swing).
 */
export function buildSpecies(def: SpeciesDef, detail: number, merged = false): BuiltSpecies {
  const c = resolveColors(def);
  const h = clamp(def.size, SPECIES_LIMITS.minSize, SPECIES_LIMITS.maxSize);
  const shape = def.body.shape;
  const w = h * (def.body.width ?? DEFAULT_WIDTH[shape]);
  const d = shape === 'segmented' && def.body.trail ? w : h * (def.body.depth ?? def.body.width ?? DEFAULT_WIDTH[shape]);
  const sides = detail >= 0.9 ? 8 : detail >= 0.6 ? 7 : 6;
  const eyeSides = detail >= 0.6 ? 6 : 5;

  const body = new Sculpt();
  const glow = new Sculpt();
  const segments = shape === 'segmented' ? segmentsOf(def, h, w) : [];
  const head = segments.length ? (def.body.trail ? segments[0] : segments[segments.length - 1]) : null;

  const radiusAt = (t: number): number => {
    if (shape !== 'segmented') return (w / 2) * profileRadius(PROFILES[shape], clamp(t, 0, 1));
    let best = 0;
    const y = t * h;
    for (const segment of segments) {
      const dy = y - segment.y;
      if (Math.abs(dy) < segment.ry) best = Math.max(best, segment.r * Math.sqrt(1 - (dy * dy) / (segment.ry * segment.ry)));
    }
    return best;
  };
  const kit: PartKit = { h, w, d, radiusAt, c };

  /* ------------------------------------------------------------- the body */
  if (shape === 'segmented') {
    segments.forEach((segment, i) => {
      body.ball(segment.r, sides, 5, i % 2 === 0 ? c.skin : shade(c.skin, -0.12), { p: [0, segment.y, segment.z], s: [1, segment.ry / segment.r, 1] });
    });
  } else {
    const profile = PROFILES[shape].map(([r, y]) => [(r * w) / 2, y * h] as const);
    body.lathe(profile, sides, c.skin, { s: [1, 1, d / w] });
  }
  const patch = def.body.patch ?? 0.5;
  if (patch > 0 && shape !== 'bell') {
    const at = shape === 'cone' ? 0.3 : 0.36;
    const r = head && def.body.trail ? head.r * 0.9 : radiusAt(at);
    const rz = head && def.body.trail ? head.r * 0.9 : r * (d / w);
    const z = head && def.body.trail ? head.z : 0;
    body.ball(1, sides, 4, c.belly, { p: [0, h * (0.06 + patch * 0.42), z - rz * 0.52], s: [r * 0.7, h * patch * 0.42, rz * 0.52] });
  }

  /* ----------------------------------------------------------------- eyes */
  const eyeCount = clamp(Math.round(def.eyes.count), 0, SPECIES_LIMITS.maxEyes);
  const eyeR = h * (def.eyes.size ?? 0.1);
  const eyeT = def.eyes.height ?? DEFAULT_EYE_HEIGHT[shape];
  const spread = def.eyes.spread ?? 0.42;
  const stalk = h * (def.eyes.stalks ?? 0);
  const eyesGlow = def.eyes.glow === true;
  for (let i = 0; i < eyeCount; i++) {
    const k = eyeCount === 1 ? 0 : (i / (eyeCount - 1)) * 2 - 1;
    const angle = k * spread;
    const lifted = eyeCount === 3 && i === 1 ? 0.08 : 0;
    let px: number;
    let py: number;
    let pz: number;
    if (head && def.body.trail) {
      px = Math.sin(angle) * head.r * 0.9;
      py = head.y + head.r * 0.3;
      pz = head.z - Math.cos(angle) * head.r * 0.9;
    } else {
      const r = radiusAt(eyeT + lifted) * 0.93;
      px = Math.sin(angle) * r;
      py = h * (eyeT + lifted);
      pz = -Math.cos(angle) * r * (d / w);
    }
    const nx = Math.sin(angle);
    const nz = -Math.cos(angle);
    if (stalk > 0) {
      const tx = px + nx * stalk * 0.35;
      const ty = py + stalk;
      const tz = pz + nz * stalk * 0.2;
      body.beam([px, py, pz], [tx, ty, tz], eyeR * 0.45, eyeR * 0.45, c.limb);
      px = tx;
      py = ty;
      pz = tz;
    }
    body.ball(eyeR, eyeSides, 4, c.eye, { p: [px + nx * eyeR * 0.3, py, pz + nz * eyeR * 0.3] });
    const out = eyeR * 0.95;
    const pupil = eyeR * 0.52;
    const target = eyesGlow ? glow : body;
    target.ball(pupil, eyeSides, 3, c.pupil, { p: [px + nx * out, py, pz + nz * out], s: [1, 1, 0.7] });
  }

  /* ---------------------------------------------------------------- limbs */
  const limbKind = def.limbs.kind;
  const mounts: LimbMount[] = [];
  let limb: Sculpt | null = null;
  let lift = 0;
  const hover = def.gait.kind === 'glide' ? (def.gait.hover ?? 0.35) : def.gait.kind === 'drift' ? (def.gait.hover ?? 1.6) : 0;
  const mount = (x: number, y: number, z: number, rx: number, ry: number, rz: number, axis: 0 | 1 | 2, phase: number, amp: number, trail = 0): void => {
    const rest = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')),
      new THREE.Vector3(1, 1, 1),
    );
    mounts.push({ rest, axis, phase, amp, trail });
  };
  if (limbKind === 'legs') {
    const count = clamp(Math.round((def.limbs.count ?? 2) / 2) * 2, 2, SPECIES_LIMITS.maxLimbs);
    const length = def.limbs.length ?? h * 0.32;
    const thick = def.limbs.width ?? h * 0.09;
    const splay = def.limbs.splay ?? 0.12;
    limb = new Sculpt();
    limb.cyl(thick * 0.5, thick * 0.38, length, 5, c.limb, { p: [0, -length / 2, 0] });
    limb.box(thick * 1.7, thick * 0.6, thick * 2.3, c.accent, { p: [0, -length + thick * 0.3, -thick * 0.45] });
    const pairs = count / 2;
    const hipY = h * 0.07;
    const hipX = Math.max(radiusAt(0.1) * 0.62, w * 0.16);
    for (let pair = 0; pair < pairs; pair++) {
      const z = pairs === 1 ? 0 : (pair / (pairs - 1) - 0.5) * d * 0.56;
      for (const side of [-1, 1] as const) {
        const phase = ((pair + (side > 0 ? 0 : 1)) % 2) * 0.5;
        // Sideways walkers swing their legs across the body instead of along it.
        mount(side * hipX, hipY, z, 0, 0, side * splay, def.gait.sideways ? 2 : 0, phase, 0.55);
      }
    }
    lift = length * Math.cos(splay) - hipY;
  } else if (limbKind === 'tentacles') {
    const count = clamp(Math.round(def.limbs.count ?? 4), 2, SPECIES_LIMITS.maxLimbs);
    const length = def.limbs.length ?? h * 0.5;
    const thick = def.limbs.width ?? h * 0.08;
    limb = new Sculpt();
    // Three joints, each thinner, curling outward a little.
    const third = length / 3;
    limb.cyl(thick * 0.42, thick * 0.5, third, 4, c.limb, { p: [0, -third * 0.5, 0] });
    limb.cyl(thick * 0.32, thick * 0.42, third, 4, c.limb, { p: [0, -third * 1.5, third * 0.06], r: [-0.12, 0, 0] });
    limb.cyl(thick * 0.16, thick * 0.32, third, 4, c.accent, { p: [0, -third * 2.45, third * 0.2], r: [-0.3, 0, 0] });
    const ring = Math.max(radiusAt(0.12) * 0.62, w * 0.15);
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * TAU + Math.PI / count;
      mount(Math.sin(angle) * ring, h * 0.1, Math.cos(angle) * ring * (d / w), -0.2, angle, 0, 0, i / count, 0.3, 0.5);
    }
    lift = Math.max(hover, length * 0.82);
  } else if (limbKind === 'fins' || limbKind === 'wings') {
    const length = def.limbs.length ?? h * (limbKind === 'fins' ? 0.42 : 0.8);
    const broad = def.limbs.width ?? length * (limbKind === 'fins' ? 0.5 : 0.7);
    limb = new Sculpt();
    if (limbKind === 'fins') {
      // A flattened spike lying along +x.
      limb.cyl(0.02, broad / 2, length, 4, c.limb, { p: [length / 2, 0, 0], r: [0, 0, -HALF_PI], s: [0.24, 1, 1] });
      limb.box(length * 0.3, broad * 0.08, broad * 0.5, c.accent, { p: [length * 0.82, 0, 0] });
    } else {
      // A sail: a thin triangle rising from the shoulder, with a spar along its lower edge.
      limb.prism([[0, -broad * 0.12], [length, broad * 0.16], [length * 0.12, broad]], h * 0.03, c.accent);
      limb.beam([0, -broad * 0.12, 0], [length, broad * 0.16, 0], h * 0.035, h * 0.035, c.limb);
    }
    const y = h * (limbKind === 'fins' ? 0.42 : 0.62);
    const x = radiusAt(limbKind === 'fins' ? 0.42 : 0.62) * 0.86;
    const back = limbKind === 'wings' ? d * 0.18 : 0;
    mount(x, y, back, 0, 0, limbKind === 'fins' ? -0.25 : 0.1, 2, 0, limbKind === 'fins' ? 0.42 : 0.26);
    mount(-x, y, back, 0, Math.PI, limbKind === 'fins' ? -0.25 : 0.1, 2, 0, limbKind === 'fins' ? 0.42 : 0.26);
    lift = hover;
  } else if (limbKind === 'foot') {
    const length = def.limbs.length ?? h * 0.14;
    limb = new Sculpt();
    limb.ball(1, sides, 3, c.limb, { p: [0, -length * 0.45, 0], s: [w * 0.44, length * 0.62, d * 0.5] });
    limb.box(w * 0.5, length * 0.3, d * 0.2, c.accent, { p: [0, -length * 0.82, -d * 0.42] });
    mount(0, h * 0.04, 0, 0, 0, 0, 0, 0, 0.1);
    lift = Math.max(hover, length * 0.86);
  } else if (limbKind === 'tether') {
    const length = def.limbs.length ?? Math.max(0.4, hover);
    const thick = def.limbs.width ?? 0.03;
    limb = new Sculpt();
    limb.box(thick, length, thick, c.limb, { p: [0, -length / 2, 0] });
    limb.cyl(0.02, h * 0.1, h * 0.14, 5, c.accent, { p: [0, -length + h * 0.07, 0] });
    mount(0, h * 0.03, 0, 0, 0, 0, 0, 0, 0.12, 0.45);
    lift = Math.max(hover, length);
  } else {
    lift = hover;
  }

  /* ------------------------------------------------------------- ornament */
  const kind = def.ornament.kind;
  let ornament: Sculpt | null = null;
  let ornamentGlow: Sculpt | null = null;
  let ornamentRest: THREE.Matrix4 | null = null;
  let ornamentTrail = def.ornament.trail ?? 0;
  const top = head ? head.y + head.ry : h;
  const crownZ = head ? head.z : 0;
  let sway = clamp(def.ornament.sway ?? (kind === 'antenna' ? 0.6 : kind === 'lantern' ? 0.45 : kind === 'scarf' ? 0.8 : kind === 'custom' ? 0.4 : 0), 0, 1);
  let crown = top;
  if (kind === 'antenna') {
    const size = def.ornament.size ?? h * 0.42;
    ornament = new Sculpt();
    ornamentGlow = new Sculpt();
    ornament.beam([0, -h * 0.03, 0], [0, size, -size * 0.14], h * 0.035, h * 0.035, c.limb);
    (def.ornament.glow ? ornamentGlow : ornament).ball(h * 0.075, eyeSides, 4, c.accent, { p: [0, size + h * 0.03, -size * 0.14] });
    ornamentRest = new THREE.Matrix4().makeTranslation(0, top * 0.985, crownZ);
    crown = top + size + h * 0.1;
  } else if (kind === 'crest') {
    const size = def.ornament.size ?? h * 0.22;
    for (const k of [-1, 0, 1]) {
      const at = clamp(0.96 - Math.abs(k) * 0.07, 0, 1);
      body.cyl(0.01, size * 0.3, size * (1 - Math.abs(k) * 0.25), 4, c.accent, { p: [0, top * at + size * 0.32, crownZ + k * Math.min(d, w) * 0.2], r: [k * 0.3, 0, 0] });
    }
    sway = 0;
    crown = top + size * 0.8;
  } else if (kind === 'shell') {
    const size = def.ornament.size ?? w * 0.5;
    const z = (head && def.body.trail ? 0 : d * 0.16);
    body.ball(size, sides, 4, c.accent, { p: [0, h * 0.5, z], r: [0.55, 0, 0], s: [1, 1.05, 1] }, 0, HALF_PI);
    body.torus(size * 0.98, size * 0.09, 4, sides, shade(c.accent, -0.3), { p: [0, h * 0.5, z], r: [0.55 + HALF_PI, 0, 0] });
    sway = 0;
  } else if (kind === 'lantern') {
    const size = def.ornament.size ?? h * 0.95;
    ornament = new Sculpt();
    ornamentGlow = new Sculpt();
    const hook: [number, number, number] = [0, size * 0.92, -size * 0.3];
    ornament.beam([0, 0, 0], [0, size * 0.8, -size * 0.08], h * 0.04, h * 0.04, c.limb);
    ornament.beam([0, size * 0.8, -size * 0.08], hook, h * 0.035, h * 0.035, c.limb);
    // Big enough to be the thing that is seen of its bearer from afar.
    const lamp = Math.max(h * 0.17, 0.13);
    const ly = hook[1] - lamp * 1.9;
    ornament.box(h * 0.02, lamp * 0.9, h * 0.02, c.limb, { p: [0, hook[1] - lamp * 0.45, hook[2]] });
    ornament.cyl(lamp * 0.2, lamp * 0.75, lamp * 0.4, 5, c.accent, { p: [0, ly + lamp * 0.85, hook[2]] });
    ornament.cyl(lamp * 0.7, lamp * 0.5, lamp * 0.22, 5, c.accent, { p: [0, ly - lamp * 0.7, hook[2]] });
    (def.ornament.glow === false ? ornament : ornamentGlow).cyl(lamp * 0.58, lamp * 0.58, lamp * 1.25, 5, c.glow, { p: [0, ly, hook[2]] });
    ornamentRest = new THREE.Matrix4().makeTranslation(radiusAt(0.4) * 0.95, h * 0.38, -d * 0.12);
    crown = Math.max(top, h * 0.38 + size);
  } else if (kind === 'scarf') {
    const size = def.ornament.size ?? h * 0.5;
    const at = shape === 'cone' ? 0.72 : 0.7;
    const neck = radiusAt(at);
    body.torus(neck * 1.04, h * 0.05, 4, sides, c.accent, { p: [0, h * at, crownZ], r: [HALF_PI, 0, 0], s: [1, d / w, 1] });
    ornament = new Sculpt();
    ornament.box(h * 0.13, size, h * 0.03, c.accent, { p: [0, -size / 2, 0] });
    ornament.box(h * 0.13, size * 0.16, h * 0.035, shade(c.accent, -0.25), { p: [0, -size * 0.92, 0] });
    ornamentRest = new THREE.Matrix4().compose(
      new THREE.Vector3(neck * 0.5, h * at, crownZ + neck * (d / w) * 0.86),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.35, 0, 0)),
      new THREE.Vector3(1, 1, 1),
    );
    ornamentTrail = def.ornament.trail ?? 0.9;
  } else if (kind === 'custom' && def.ornament.build) {
    ornament = new Sculpt();
    ornamentGlow = new Sculpt();
    def.ornament.build(ornament, ornamentGlow, kit);
    const at = def.ornament.mount ?? [0, top, 0];
    ornamentRest = new THREE.Matrix4().makeTranslation(at[0], at[1], at[2]);
    crown = Math.max(top, at[1] + (def.ornament.size ?? 0));
  }

  def.extra?.(body, glow, kit);

  /* ---------------------------------------------------- what swings, what is rigid */
  const rigid = merged || sway <= 0;
  if (ornament && ornamentRest && rigid) {
    const baked = ornament.build();
    body.merge(baked, ornamentRest);
    baked.dispose();
    if (ornamentGlow && ornamentGlow.triangles > 0) {
      const lit = ornamentGlow.build();
      glow.merge(lit, ornamentRest);
      lit.dispose();
    }
    ornament = null;
    ornamentGlow = null;
  }
  if (limb && merged) {
    const baked = limb.build();
    for (const m of mounts) body.merge(baked, m.rest);
    baked.dispose();
    limb = null;
  }

  // One glow mesh per people: it rides the ornament when that swings and glows, else the body.
  const glowOnOrnament = ornament !== null && ornamentGlow !== null && ornamentGlow.triangles > 0;
  const glowSculpt = glowOnOrnament ? ornamentGlow : glow;
  const eyesLost = glowOnOrnament && glow.triangles > 0;
  if (eyesLost) {
    // The pupils cannot glow as well: paint them where they were.
    const dark = glow.build();
    body.merge(dark);
    dark.dispose();
  }

  const bodyGeometry = body.build();
  const limbGeometry = limb && limb.triangles > 0 ? limb.build() : null;
  const ornamentGeometry = ornament && ornament.triangles > 0 ? ornament.build() : null;
  const glowGeometry = glowSculpt && glowSculpt.triangles > 0 ? glowSculpt.build() : null;
  const count = (geometry: THREE.BufferGeometry | null): number => (geometry ? (geometry.getIndex()?.count ?? 0) / 3 : 0);
  const reach = limbKind === 'fins' || limbKind === 'wings' ? (def.limbs.length ?? h * 0.5) * 0.5 : 0;
  const radius = Math.max(0.3, Math.max(w, def.body.trail ? d * 1.6 : d) * 0.55 + reach);
  // The furthest vertex from the axis and the highest, every part where it rests on the body:
  // what a custom part or `extra` adds (a hat, a ring over the head) counts as well.
  let girth = radius;
  let highest = crown;
  const point = new THREE.Vector3();
  const measure = (geometry: THREE.BufferGeometry | null, rest: THREE.Matrix4 | null): void => {
    const positions = geometry?.getAttribute('position');
    if (!positions) return;
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i);
      if (rest) point.applyMatrix4(rest);
      girth = Math.max(girth, Math.hypot(point.x, point.z));
      highest = Math.max(highest, point.y);
    }
  };
  measure(bodyGeometry, null);
  if (limbGeometry) for (const m of mounts) measure(limbGeometry, m.rest);
  if (ornamentGeometry) measure(ornamentGeometry, ornamentRest);
  if (glowGeometry) measure(glowGeometry, glowOnOrnament && ornamentGeometry ? ornamentRest : null);
  // What streams back when it hurries (a tether, a scarf, a kite's line) swings out further
  // than it hangs: as far as its length carries it at the steepest it trails, leaning body included.
  const lengthOf = (geometry: THREE.BufferGeometry): number => {
    const positions = geometry.getAttribute('position');
    let far = 0;
    for (let i = 0; i < positions.count; i++) far = Math.max(far, point.fromBufferAttribute(positions, i).length());
    return far;
  };
  const swung = (rest: THREE.Matrix4, length: number, trail: number): number =>
    Math.hypot(rest.elements[12], rest.elements[14]) + length * Math.sin(Math.min(Math.PI / 2, Math.abs(trail) * 1.4 + 0.4));
  if (limbGeometry) {
    const length = lengthOf(limbGeometry);
    for (const m of mounts) if (m.trail !== 0) girth = Math.max(girth, swung(m.rest, length, m.trail));
  }
  if (ornamentGeometry && ornamentRest && ornamentTrail !== 0) girth = Math.max(girth, swung(ornamentRest, lengthOf(ornamentGeometry), ornamentTrail));

  return {
    def,
    colors: c,
    body: bodyGeometry,
    limb: limbGeometry,
    mounts: limbGeometry ? mounts : [],
    walks: limbKind === 'legs' || limbKind === 'foot',
    ornament: ornamentGeometry,
    ornamentRest: ornamentGeometry ? ornamentRest : null,
    sway: ornamentGeometry ? sway : 0,
    ornamentTrail,
    glow: glowGeometry,
    glowOn: glowOnOrnament && ornamentGeometry ? 'ornament' : 'body',
    h,
    w,
    d,
    lift,
    radius,
    top: lift + highest,
    girth,
    triangles: count(bodyGeometry) + count(limbGeometry) * (limbGeometry ? mounts.length : 0) + count(ornamentGeometry) + count(glowGeometry),
    dispose() {
      bodyGeometry.dispose();
      limbGeometry?.dispose();
      ornamentGeometry?.dispose();
      glowGeometry?.dispose();
    },
  };
}
