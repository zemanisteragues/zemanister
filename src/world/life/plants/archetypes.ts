/**
 * The plant kit's shapes: thirteen parametric archetypes from which very different plants
 * are made by numbers and colours alone.
 *
 *   tiered    a trunk with canopy tiers (oak, umbrella tree), optional fruit
 *   cap       a tall cap on a stalk (mushrooms), optionally a cluster
 *   crystal   a crystal or glass flower: shards or blades round a core
 *   ribbon    a trunk whose leaves are ribbons that stream downwind
 *   fern      fronds arching from a point; on a stem it is a palm
 *   puff      a ball on a stalk, with side balls and fuzz
 *   reeds     a clump of thin blades, optionally with heads
 *   bottle    a bottle or barrel trunk with a tuft, spikes or arms (cacti)
 *   conifer   flat tiers up a trunk; star-shaped, or lying along the ground
 *   coral     a branching stem with bulbs, thorns or cups at its tips
 *   kelp      a tall wavy or coiled stalk with leaves and bladders; standing or hanging
 *   flake     a flat many-armed star on a stem (upright, or as level tiers)
 *   mound     low cushions of moss, round or flat-topped
 *
 * Each returns a `PlantShape`: its measures and a `build` that draws it at three levels of
 * detail with the same outline and colours: FULL for a tree seen near, LIGHT for a small plant
 * seen near (a few dozen triangles: there are hundreds of them), SIMPLE for far away (a
 * handful). Model space is the sprig's: metres, root at the origin, +Y up, front towards -Z.
 * A shape is built once per species; plants of one species differ by size, turn and tint.
 */
import * as THREE from 'three';
import { mulberry, type Random } from './rand';
import { Sprig, blend, shade, type Tone, type V3 } from './sprig';

const TAU = Math.PI * 2;
const UP: V3 = [0, 1, 0];

/** The levels of detail a shape is drawn at. */
export const FULL = 0;
export const LIGHT = 1;
export const SIMPLE = 2;
export type Detail = typeof FULL | typeof LIGHT | typeof SIMPLE;

/** One of three numbers by level of detail. */
const pick = (lod: Detail, full: number, light: number, simple: number): number => (lod === FULL ? full : lod === LIGHT ? light : simple);

/** The shape of one species. */
export interface PlantShape {
  /** The archetype it was made from. */
  readonly kind: string;
  /** Height of the model, metres (the material bends a plant by its height). */
  readonly height: number;
  /** Radius of its solid part at the height of the rover's hull: the collider of a 'solid' species. */
  readonly trunk: number;
  /** Radius of the whole plant: how near the rover must come to touch it. */
  readonly spread: number;
  /** Its main colour: what flies off when it snaps. */
  readonly color: string;
  /** How readily it moves in the wind, 0 a rock … 1 grass; and how much of that is the root (1) or only the top (3). */
  readonly sway: number;
  readonly stiff: number;
  /** Where the shape itself says how it moves: radians a second, the share that is a steady lean, and along / across / up. */
  readonly swaySpeed?: number;
  readonly swayBias?: number;
  readonly swayMix?: readonly [number, number, number];
  /** Share of the height at which its head begins (what rises when a species lifts its head). Default 0.7. */
  readonly head?: number;
  /** Draw it into `sprig` at a level of detail. `random` is seeded by the species. */
  build(sprig: Sprig, lod: Detail, random: Random): void;
}

/** A shape as the geometry of one level of detail. */
export function shapeGeometry(shape: PlantShape, lod: Detail, seed = 1): THREE.BufferGeometry {
  const sprig = new Sprig();
  sprig.height = Math.max(0.05, shape.height);
  sprig.sway = shape.sway;
  sprig.stiff = shape.stiff;
  shape.build(sprig, lod, mulberry(seed));
  return sprig.build();
}

/** Several shapes as one: a palm is a `bottle` trunk under a `fern`. Each part may be lifted and turned. */
export function combine(parts: readonly { shape: PlantShape; y?: number; turn?: number; scale?: number }[]): PlantShape {
  let height = 0;
  let trunk = 0;
  let spread = 0;
  for (const part of parts) {
    const scale = part.scale ?? 1;
    height = Math.max(height, (part.y ?? 0) + part.shape.height * scale);
    spread = Math.max(spread, part.shape.spread * scale);
    if ((part.y ?? 0) < 0.5) trunk = Math.max(trunk, part.shape.trunk * scale);
  }
  const first = parts[0].shape;
  return {
    kind: parts.map((part) => part.shape.kind).join('+'),
    height,
    trunk,
    spread,
    color: parts[parts.length - 1].shape.color,
    sway: first.sway,
    stiff: first.stiff,
    build(sprig, lod, random) {
      for (const part of parts) {
        sprig.push({ p: [0, part.y ?? 0, 0], r: [0, part.turn ?? 0, 0], s: part.scale ?? 1 });
        part.shape.build(sprig, lod, random);
        sprig.pop();
      }
    },
  };
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Rotation that takes +Y to the unit vector (x, y, z). */
function aim(x: number, y: number, z: number): THREE.Quaternion {
  return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(x, y, z).normalize());
}

/* ------------------------------------------------------------------ tiered */

export interface TieredParams {
  height: number;
  trunk: { radius: number; top?: number; color: string; bend?: number };
  canopy: {
    tiers: number;
    /** Radius of the lowest tier, and of the top one as a share of it (default 0.6). */
    radius: number;
    taper?: number;
    /** Share of the height at which the canopy begins. */
    start: number;
    /** 'round' faceted balls, 'cone' stacked cones, 'dome' umbrellas, 'slab' flat decks. */
    shape: 'round' | 'cone' | 'dome' | 'slab';
    color: string;
    /** Colour of the top tier (default: a lighter `color`). */
    color2?: string;
    glow?: number;
  };
  fruit?: { count: number; radius: number; color: string; glow?: number };
  sway?: number;
}

/** A trunk with canopy tiers. */
export function tiered(p: TieredParams): PlantShape {
  const span = p.height * (1 - p.canopy.start);
  return {
    kind: 'tiered',
    head: p.canopy.start,
    height: p.height,
    trunk: p.trunk.radius,
    spread: p.canopy.radius,
    color: p.canopy.color,
    sway: p.sway ?? 0.5,
    stiff: 2,
    build(s, lod, random) {
      const far = lod === SIMPLE;
      const light = lod !== FULL;
      const H = p.height;
      const bend = p.trunk.bend ?? 0;
      const top = p.trunk.top ?? p.trunk.radius * 0.5;
      const trunkTop = H * p.canopy.start + span * 0.45;
      s.tube(
        [
          [0, 0, 0],
          [bend * 0.7, trunkTop * 0.55, 0],
          [bend, trunkTop, 0],
        ],
        [p.trunk.radius, lerp(p.trunk.radius, top, 0.6), top],
        pick(lod, 6, 4, 3),
        shade(p.trunk.color, 0.8),
        p.trunk.color,
      );
      const n = p.canopy.tiers;
      const drawn = far ? Math.min(2, n) : n;
      const top2 = p.canopy.color2 ?? `#${shade(p.canopy.color, 1.25).getHexString()}`;
      const sides = pick(lod, 7, 5, 4);
      s.glow = p.canopy.glow ?? 0;
      for (let i = 0; i < drawn; i++) {
        const t = drawn === 1 ? 0 : i / (drawn - 1);
        const r = p.canopy.radius * lerp(1, p.canopy.taper ?? 0.6, t);
        const band = span / drawn;
        const y = H * p.canopy.start + band * (i + 0.5);
        const x = bend * Math.min(1, y / trunkTop) + (random() - 0.5) * r * 0.24;
        const z = (random() - 0.5) * r * 0.24;
        const low = blend(p.canopy.color, top2, t * 0.8);
        const high = blend(p.canopy.color, top2, Math.min(1, t * 0.8 + 0.45));
        if (p.canopy.shape === 'round') {
          const ry = Math.max(band * 0.72, r * 0.5);
          if (far) s.gem(1, low, { p: [x, y, z], s: [r, ry, r], r: [0, random() * TAU, 0] }, high);
          else s.ball(1, 0, low, { p: [x, y, z], s: [r, ry, r], r: [random() * 0.5, random() * TAU, 0] }, high);
        } else if (p.canopy.shape === 'cone') {
          s.cone(r, band * 1.7, sides, low, { p: [x, y - band * 0.6, z], r: [0, random() * TAU, 0] }, high);
        } else if (p.canopy.shape === 'dome') {
          const h = Math.max(band * 0.8, r * 0.42);
          s.lathe(
            light
              ? [
                  [r, 0],
                  [r * 0.55, h * 0.8],
                  [0, h],
                ]
              : [
                  [r, 0],
                  [r * 0.86, h * 0.45],
                  [r * 0.45, h * 0.9],
                  [0, h],
                ],
            sides,
            low,
            { p: [x, y - h * 0.4, z] },
            high,
          );
          if (!far) s.plate(r * 0.98, sides, shade(low, 0.7), { p: [x, y - h * 0.4 + 0.01, z] });
        } else {
          const h = Math.max(0.12, band * 0.34);
          s.cyl(r * 0.86, r, h, pick(lod, 8, 6, 5), low, { p: [x, y - h / 2, z] }, true, high);
        }
      }
      if (p.fruit) {
        s.glow = p.fruit.glow ?? 0;
        const count = Math.min(p.fruit.count, pick(lod, 99, 5, 3));
        for (let k = 0; k < count; k++) {
          const angle = (k / count) * TAU + random() * 0.8;
          const tier = k % drawn;
          const t = drawn === 1 ? 0 : tier / (drawn - 1);
          const r = p.canopy.radius * lerp(1, p.canopy.taper ?? 0.6, t) * 0.82;
          const y = H * p.canopy.start + (span / drawn) * (tier + 0.18);
          const at: V3 = [Math.cos(angle) * r, y, Math.sin(angle) * r];
          if (light) s.chip(p.fruit.radius * 1.5, p.fruit.color, { p: at });
          else s.gem(p.fruit.radius, p.fruit.color, { p: at, s: [1, 1.25, 1] });
        }
      }
      s.glow = 0;
    },
  };
}

/* --------------------------------------------------------------------- cap */

export interface CapParams {
  height: number;
  stalk: { radius: number; top?: number; color: string; bend?: number };
  cap: {
    radius: number;
    height: number;
    shape: 'dome' | 'cone' | 'flat' | 'bell';
    /** Colour at the rim, and at the crown (default: lighter). */
    color: string;
    color2?: string;
    /** The underside, and how brightly it is lit from within. */
    under?: string;
    glow?: number;
    /** Self-light of the cap's own skin. */
    skin?: number;
    spots?: { count: number; size: number; color: string; glow?: number };
  };
  /** Smaller ones round the foot. */
  cluster?: number;
  sway?: number;
}

/** A tall cap on a stalk. */
export function cap(p: CapParams): PlantShape {
  return {
    kind: 'cap',
    head: Math.max(0.1, (p.height - p.cap.height) / p.height),
    height: p.height,
    trunk: p.stalk.radius,
    spread: p.cap.radius,
    color: p.cap.color,
    sway: p.sway ?? 0.35,
    stiff: 1.6,
    build(s, lod, random) {
      const far = lod === SIMPLE;
      const light = lod !== FULL;
      const one = (scale: number, x: number, z: number, tilt: number, turn: number, small: boolean): void => {
        s.push({ p: [x, 0, z], r: [0, turn, tilt], s: scale });
        const R = p.cap.radius;
        const h = p.cap.height;
        const bend = p.stalk.bend ?? 0;
        const yc = p.height - h;
        const top = p.stalk.top ?? p.stalk.radius * 0.7;
        if (small) {
          s.strip([[0, 0, 0], [bend, yc + h * 0.3, 0]], [p.stalk.radius * 2.4, top * 2.4], [0, 0, 1], shade(p.stalk.color, 0.82), p.stalk.color);
        } else if (light) {
          s.tube([[0, 0, 0], [bend, yc + h * 0.3, 0]], [p.stalk.radius, top], 3, shade(p.stalk.color, 0.82), p.stalk.color);
        } else {
          s.tube(
            [
              [0, 0, 0],
              [bend * 0.8, yc * 0.55, 0],
              [bend, yc + h * 0.3, 0],
            ],
            [p.stalk.radius, lerp(p.stalk.radius, top, 0.7), top],
            6,
            shade(p.stalk.color, 0.82),
            p.stalk.color,
          );
        }
        const sides = small ? 4 : pick(lod, 8, 6, 5);
        const crown = p.cap.color2 ?? `#${shade(p.cap.color, 1.3).getHexString()}`;
        let profile: [number, number][];
        if (small) {
          // One of the little ones round the foot of a small plant: a plain cone is enough.
          profile = [
            [R, 0],
            [0, h],
          ];
        } else if (light) {
          profile =
            p.cap.shape === 'flat'
              ? [
                  [R, 0],
                  [R * 0.5, h],
                  [0, h],
                ]
              : [
                  [R, 0],
                  [R * 0.6, h * 0.72],
                  [0, h],
                ];
        } else if (p.cap.shape === 'cone') {
          profile = [
            [R, 0],
            [R * 0.5, h * 0.55],
            [0, h],
          ];
        } else if (p.cap.shape === 'flat') {
          profile = [
            [R, 0],
            [R * 0.94, h * 0.6],
            [R * 0.4, h],
            [0, h],
          ];
        } else if (p.cap.shape === 'bell') {
          profile = [
            [R * 0.86, -h * 0.3],
            [R, 0],
            [R * 0.72, h * 0.55],
            [R * 0.3, h * 0.92],
            [0, h],
          ];
        } else {
          profile = [
            [R, 0],
            [R * 0.88, h * 0.4],
            [R * 0.5, h * 0.84],
            [0, h],
          ];
        }
        s.glow = p.cap.skin ?? 0;
        s.lathe(profile, sides, p.cap.color, { p: [bend, yc, 0], r: [0, random() * TAU, 0] }, crown);
        s.glow = p.cap.glow ?? 0;
        s.plate(R * 0.97, sides, p.cap.under ?? shade(p.cap.color, 0.6), { p: [bend, yc + 0.012, 0] });
        if (p.cap.spots && !light && scale === 1) {
          s.glow = p.cap.spots.glow ?? 0;
          for (let k = 0; k < p.cap.spots.count; k++) {
            const angle = (k / p.cap.spots.count) * TAU + random();
            const out = R * (0.3 + 0.38 * random());
            // On the skin: the dome falls away from the crown roughly as a quarter circle.
            const lift = h * Math.sqrt(Math.max(0, 1 - (out / R) * (out / R))) * (p.cap.shape === 'flat' ? 1.02 : 0.96);
            s.chip(p.cap.spots.size * 1.2, p.cap.spots.color, { p: [bend + Math.cos(angle) * out, yc + lift, Math.sin(angle) * out], s: [1, 0.5, 1], r: [0, angle, 0] });
          }
        }
        s.glow = 0;
        s.pop();
      };
      one(1, 0, 0, 0, 0, false);
      const extra = far ? 0 : (p.cluster ?? 0);
      for (let k = 0; k < extra; k++) {
        const angle = (k / Math.max(1, extra)) * TAU + 0.7 + random() * 0.6;
        const out = p.cap.radius * (0.75 + random() * 0.35);
        one(0.42 + random() * 0.22, Math.cos(angle) * out, Math.sin(angle) * out, -0.22 * Math.cos(angle), -angle, light);
      }
    },
  };
}

/* ----------------------------------------------------------------- crystal */

export interface CrystalParams {
  stem: { height: number; radius: number; color: string };
  petals: {
    count: number;
    length: number;
    width: number;
    /** Radians from straight up: 0 a closed bud, a quarter turn a flat rosette. */
    open: number;
    color: string;
    tip?: string;
    glow?: number;
    rows?: 1 | 2;
    /** 'shard' is a long gem; 'blade' a flat leaf of glass. */
    style?: 'shard' | 'blade';
  };
  core?: { radius: number; color: string; glow?: number };
  leaves?: { count: number; length: number; width: number; color: string };
  sway?: number;
}

/** A crystal or glass flower. */
export function crystal(p: CrystalParams): PlantShape {
  const height = p.stem.height + Math.max(p.petals.length * Math.cos(p.petals.open), p.core?.radius ?? 0);
  return {
    kind: 'crystal',
    height,
    trunk: p.stem.radius,
    spread: Math.max(0.15, p.petals.length * Math.sin(p.petals.open) + (p.core?.radius ?? 0)),
    color: p.petals.color,
    sway: p.sway ?? 0.3,
    stiff: 1.8,
    build(s, lod, random) {
      const far = lod === SIMPLE;
      const light = lod !== FULL;
      const h = p.stem.height;
      if (h > 0.02) {
        s.tube(
          [
            [0, 0, 0],
            [0, h, 0],
          ],
          [p.stem.radius, p.stem.radius * 0.7],
          light ? 3 : 5,
          shade(p.stem.color, 0.8),
          p.stem.color,
        );
      }
      const tip = p.petals.tip ?? p.petals.color;
      const hub = p.core ? p.core.radius * 0.5 : 0;
      const rows = far ? 1 : (p.petals.rows ?? 1);
      s.glow = p.petals.glow ?? 0;
      for (let row = 0; row < rows; row++) {
        const count = far ? Math.min(4, p.petals.count) : p.petals.count;
        const open = p.petals.open * (row === 0 ? 1 : 0.5);
        const length = p.petals.length * (row === 0 ? 1 : 0.78);
        const turn = row * (Math.PI / count) + random() * 0.4;
        for (let k = 0; k < count; k++) {
          const angle = (k / count) * TAU + turn;
          const dx = Math.sin(open) * Math.cos(angle);
          const dy = Math.cos(open);
          const dz = Math.sin(open) * Math.sin(angle);
          const from: V3 = [dx * hub, h + dy * hub, dz * hub];
          const to: V3 = [dx * (hub + length), h + dy * (hub + length), dz * (hub + length)];
          // The flat of a blade faces up and inwards, so an open flower shows its faces to the sky.
          const face: V3 = [-Math.cos(open) * Math.cos(angle), Math.sin(open), -Math.cos(open) * Math.sin(angle)];
          const bend = { flex: [0.12, 1] as const };
          if (far) {
            const sx = -Math.sin(angle) * p.petals.width * 0.5;
            const sz = Math.cos(angle) * p.petals.width * 0.5;
            s.tri([from[0] - sx, from[1], from[2] - sz], [from[0] + sx, from[1], from[2] + sz], to, p.petals.color, bend, tip);
          } else if (p.petals.style === 'blade' || light) {
            s.kite(from, to, p.petals.width, face, p.petals.color, tip, bend, 0.42);
          } else {
            s.shard(from, to, p.petals.width, p.petals.color, tip, bend, 0.32);
          }
        }
      }
      if (p.core) {
        s.glow = p.core.glow ?? 0;
        if (light) s.chip(p.core.radius * 1.3, p.core.color, { p: [0, h, 0] });
        else s.gem(p.core.radius, p.core.color, { p: [0, h, 0], r: [0, random() * TAU, 0] });
      }
      s.glow = 0;
      if (p.leaves && !far) {
        for (let k = 0; k < p.leaves.count; k++) {
          const angle = (k / p.leaves.count) * TAU + random();
          const cos = Math.cos(angle);
          const sin = Math.sin(angle);
          const L = p.leaves.length;
          s.kite([0, 0.02, 0], [cos * L, L * 0.3, sin * L], p.leaves.width, UP, p.leaves.color, shade(p.leaves.color, 1.25));
        }
      }
    },
  };
}

/* ------------------------------------------------------------------ ribbon */

export interface RibbonParams {
  trunk: { height: number; radius: number; top?: number; color: string; bend?: number };
  ribbons: {
    count: number;
    length: number;
    width: number;
    color: string;
    color2?: string;
    tip?: string;
    /** How far the tip hangs below its root, as a share of the length. */
    sag?: number;
    /** Share of the trunk, from the top down, the ribbons are tied along. */
    span?: number;
    /** Radians the ribbons fan out sideways. */
    fan?: number;
    glow?: number;
  };
  planter?: { radius: number; height: number; color: string };
  sway?: number;
}

/** A trunk whose leaves are ribbons, streaming towards the front (-Z): turn the plant downwind. */
export function ribbon(p: RibbonParams): PlantShape {
  const base = p.planter?.height ?? 0;
  return {
    kind: 'ribbon',
    height: base + p.trunk.height,
    trunk: Math.max(p.trunk.radius, p.planter?.radius ?? 0),
    spread: Math.max(p.ribbons.length * 0.55, p.planter?.radius ?? 0),
    color: p.ribbons.color,
    sway: p.sway ?? 1,
    stiff: 2.4,
    // A flag flutters across the wind far more than it nods along it.
    swaySpeed: 3.4,
    swayBias: 0.3,
    swayMix: [0.3, 1, 0.45],
    build(s, lod, random) {
      const far = lod === SIMPLE;
      const light = lod !== FULL;
      if (p.planter) {
        s.cyl(p.planter.radius, p.planter.radius * 0.84, p.planter.height, pick(lod, 8, 6, 4), shade(p.planter.color, 0.8), undefined, false, p.planter.color);
        s.plate(p.planter.radius * 0.94, pick(lod, 8, 6, 4), shade(p.planter.color, 0.45), { p: [0, p.planter.height * 0.92, 0] });
      }
      const H = p.trunk.height;
      const bend = p.trunk.bend ?? 0;
      const top = p.trunk.top ?? p.trunk.radius * 0.45;
      s.tube(
        [
          [0, base * 0.9, 0],
          [0, base + H * 0.55, -bend * 0.4],
          [0, base + H, -bend],
        ],
        [p.trunk.radius, lerp(p.trunk.radius, top, 0.6), top],
        pick(lod, 5, 4, 3),
        shade(p.trunk.color, 0.8),
        p.trunk.color,
      );
      const count = Math.min(p.ribbons.count, pick(lod, 99, 5, 3));
      const segments = pick(lod, 5, 3, 2);
      const span = p.ribbons.span ?? 0.4;
      const fan = p.ribbons.fan ?? 0.5;
      s.glow = p.ribbons.glow ?? 0;
      for (let k = 0; k < count; k++) {
        const share = count === 1 ? 0 : k / (count - 1);
        const y0 = base + H * (1 - span * share);
        const z0 = -bend * (1 - span * share);
        const angle = fan * (share - 0.5) + (random() - 0.5) * 0.25;
        const length = p.ribbons.length * (0.75 + 0.25 * random());
        const points: V3[] = [];
        const widths: number[] = [];
        for (let j = 0; j <= segments; j++) {
          const u = j / segments;
          points.push([Math.sin(angle) * u * length, y0 - (p.ribbons.sag ?? 0.18) * u * u * length, z0 - Math.cos(angle) * u * length]);
          widths.push(p.ribbons.width * (1 - 0.45 * u));
        }
        const color = k % 2 === 1 && p.ribbons.color2 ? p.ribbons.color2 : p.ribbons.color;
        // The flat of the ribbon faces sideways, as a flag's does.
        s.strip(points, widths, [Math.cos(angle), 0, Math.sin(angle)], color, p.ribbons.tip ?? shade(color, 1.2), { flex: [0.06, 1], phase: [0, 5.5] });
      }
      s.glow = 0;
    },
  };
}

/* -------------------------------------------------------------------- fern */

export interface FernParams {
  fronds: {
    count: number;
    length: number;
    width: number;
    /** How high a frond climbs above its root before it falls, and how far its tip ends below the root. */
    rise: number;
    droop: number;
    color: string;
    tip?: string;
    rows?: 1 | 2;
    /** 0 … 1: the tips roll back up, as frost ferns and fiddleheads do. */
    curl?: number;
    glow?: number;
  };
  stem?: { height: number; radius: number; top?: number; color: string; bend?: number };
  heart?: { radius: number; color: string; glow?: number };
  sway?: number;
}

/** Fronds arching from a point; with a stem, a palm. */
export function fern(p: FernParams): PlantShape {
  const h0 = p.stem?.height ?? 0;
  return {
    kind: 'fern',
    height: h0 + Math.max(p.fronds.rise, 0.1),
    trunk: p.stem?.radius ?? 0.05,
    spread: p.fronds.length * 0.9,
    color: p.fronds.color,
    sway: p.sway ?? 0.7,
    stiff: p.stem ? 2.2 : 1.4,
    build(s, lod, random) {
      const far = lod === SIMPLE;
      const light = lod !== FULL;
      const bend = p.stem?.bend ?? 0;
      if (p.stem) {
        const top = p.stem.top ?? p.stem.radius * 0.7;
        s.tube(
          [
            [0, 0, 0],
            [bend * 0.25, h0 * 0.35, 0],
            [bend * 0.7, h0 * 0.72, 0],
            [bend, h0, 0],
          ],
          [p.stem.radius, lerp(p.stem.radius, top, 0.4), lerp(p.stem.radius, top, 0.8), top],
          pick(lod, 6, 4, 3),
          shade(p.stem.color, 0.78),
          p.stem.color,
        );
      }
      const rows = light ? 1 : (p.fronds.rows ?? 1);
      const segments = pick(lod, 4, 3, 2);
      const tipColor = p.fronds.tip ?? `#${shade(p.fronds.color, 1.3).getHexString()}`;
      const curl = p.fronds.curl ?? 0;
      const rootFlex = p.stem ? 0.55 : 0.1;
      s.glow = p.fronds.glow ?? 0;
      for (let row = 0; row < rows; row++) {
        const count = far ? Math.min(5, p.fronds.count) : row === 0 ? p.fronds.count : Math.max(3, p.fronds.count - 2);
        const length = p.fronds.length * (row === 0 ? 1 : 0.62);
        const rise = p.fronds.rise * (row === 0 ? 1 : 1.25);
        const droop = p.fronds.droop * (row === 0 ? 1 : 0.2);
        const turn = row * 0.6 + random() * TAU;
        for (let k = 0; k < count; k++) {
          const angle = (k / count) * TAU + turn + (random() - 0.5) * 0.3;
          const cos = Math.cos(angle);
          const sin = Math.sin(angle);
          const L = length * (0.82 + 0.18 * random());
          const points: V3[] = [];
          const widths: number[] = [];
          for (let j = 0; j <= segments; j++) {
            const u = j / segments;
            const back = curl * Math.max(0, u - 0.62) * Math.max(0, u - 0.62) * 5;
            const out = L * (u - back * 0.6);
            const y = h0 + rise * (1 - (1 - u) * (1 - u)) - (rise + droop) * u * u * u + curl * L * back * 0.55;
            points.push([bend + cos * out, y, sin * out]);
            widths.push(j === segments ? 0 : p.fronds.width * Math.pow(Math.sin(Math.PI * (0.14 + 0.86 * u)), 0.8));
          }
          s.strip(points, widths, UP, p.fronds.color, tipColor, { flex: [rootFlex, 1], phase: [0, 1.4] });
        }
      }
      if (p.heart) {
        s.glow = p.heart.glow ?? 0;
        if (light) s.chip(p.heart.radius * 1.3, p.heart.color, { p: [bend, h0, 0] });
        else s.gem(p.heart.radius, p.heart.color, { p: [bend, h0 - p.heart.radius * 0.2, 0] });
      }
      s.glow = 0;
    },
  };
}

/* -------------------------------------------------------------------- puff */

export interface PuffParams {
  stalk: { height: number; radius: number; color: string; bend?: number };
  ball: {
    radius: number;
    color: string;
    /** Colour of its upper faces (default: lighter). */
    color2?: string;
    glow?: number;
    /** 1: eighty faces for one big head; 0 (default): twenty. */
    detail?: 0 | 1;
    /** Height of the ball as a share of its width. */
    squash?: number;
    fuzz?: { count: number; length: number; color: string; glow?: number };
  };
  /** Side balls on short branches. */
  extra?: { count: number; scale: number };
  sway?: number;
}

/** A ball on a stalk. */
export function puff(p: PuffParams): PlantShape {
  const squash = p.ball.squash ?? 1;
  return {
    kind: 'puff',
    head: Math.max(0.1, (p.stalk.height - p.ball.radius * squash) / (p.stalk.height + p.ball.radius * squash)),
    height: p.stalk.height + p.ball.radius * squash,
    trunk: p.stalk.radius,
    spread: p.ball.radius * (p.extra ? 1.6 : 1),
    color: p.ball.color,
    sway: p.sway ?? 0.6,
    stiff: 1.5,
    build(s, lod, random) {
      const far = lod === SIMPLE;
      const light = lod !== FULL;
      const H = p.stalk.height;
      const bend = p.stalk.bend ?? 0;
      s.tube(
        [
          [0, 0, 0],
          [bend * 0.7, H * 0.55, 0],
          [bend, H, 0],
        ],
        [p.stalk.radius, p.stalk.radius * 0.8, p.stalk.radius * 0.6],
        light ? 3 : 5,
        shade(p.stalk.color, 0.8),
        p.stalk.color,
      );
      const pale = p.ball.color2 ?? `#${shade(p.ball.color, 1.3).getHexString()}`;
      const head = (x: number, y: number, z: number, r: number, detail: 0 | 1): void => {
        s.glow = p.ball.glow ?? 0;
        if (far) s.gem(r * 1.05, p.ball.color, { p: [x, y, z], s: [1, squash, 1] }, pale);
        else s.ball(r, detail, p.ball.color, { p: [x, y, z], s: [1, squash, 1], r: [random(), random() * TAU, 0] }, pale);
        if (p.ball.fuzz && !far) {
          s.glow = p.ball.fuzz.glow ?? 0;
          const hairs = light ? Math.ceil(p.ball.fuzz.count / 2) : p.ball.fuzz.count;
          for (let k = 0; k < hairs; k++) {
            // Evenly over the sphere (a golden spiral), so no side is left bald.
            const v = 1 - (2 * (k + 0.5)) / hairs;
            const ring = Math.sqrt(1 - v * v);
            const angle = k * 2.399963;
            const dx = ring * Math.cos(angle);
            const dz = ring * Math.sin(angle);
            const w = r * 0.16;
            const tip = r + p.ball.fuzz.length * (r / p.ball.radius);
            s.tri(
              [x + dx * r * 0.9 - dz * w, y + v * r * squash * 0.9, z + dz * r * 0.9 + dx * w],
              [x + dx * r * 0.9 + dz * w, y + v * r * squash * 0.9, z + dz * r * 0.9 - dx * w],
              [x + dx * tip, y + v * tip * squash, z + dz * tip],
              p.ball.fuzz.color,
            );
          }
        }
        s.glow = 0;
      };
      head(bend, H, 0, p.ball.radius, light ? 0 : (p.ball.detail ?? 0));
      const extra = far ? 0 : (p.extra?.count ?? 0);
      for (let k = 0; k < extra; k++) {
        const angle = (k / extra) * TAU + random();
        const y = H * (0.42 + 0.3 * (k / Math.max(1, extra)));
        const out = p.ball.radius * (1.1 + 0.4 * random());
        const at: V3 = [bend * (y / H) + Math.cos(angle) * out, y + out * 0.35, Math.sin(angle) * out];
        s.tube([[bend * (y / H) * 0.8, y - out * 0.2, 0], at], [p.stalk.radius * 0.6, p.stalk.radius * 0.4], 3, p.stalk.color);
        head(at[0], at[1], at[2], p.ball.radius * (p.extra?.scale ?? 0.6), 0);
      }
    },
  };
}

/* ------------------------------------------------------------------- reeds */

export interface ReedParams {
  blades: {
    count: number;
    height: number;
    width: number;
    /** Radius of the clump at the ground. */
    spread: number;
    /** How far the tips lean outwards, metres. */
    lean?: number;
    color: string;
    tip?: string;
    glow?: number;
    /** 0 … 1: how much shorter the shortest blade is. */
    uneven?: number;
  };
  heads?: { every: number; radius: number; length: number; color: string; glow?: number };
  sway?: number;
}

/** A clump of thin blades. */
export function reeds(p: ReedParams): PlantShape {
  return {
    kind: 'reeds',
    height: p.blades.height,
    trunk: 0.05,
    spread: p.blades.spread + (p.blades.lean ?? 0) * 0.6,
    color: p.blades.color,
    sway: p.sway ?? 1,
    stiff: 1.5,
    build(s, lod, random) {
      const far = lod === SIMPLE;
      const light = lod !== FULL;
      const count = far ? Math.min(4, p.blades.count) : p.blades.count;
      const tipColor = p.blades.tip ?? `#${shade(p.blades.color, 1.35).getHexString()}`;
      for (let k = 0; k < count; k++) {
        const angle = k * 2.399963 + random() * 0.5;
        const out = p.blades.spread * Math.sqrt((k + 0.5) / count);
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const h = p.blades.height * (1 - (p.blades.uneven ?? 0.35) * random());
        const lean = (p.blades.lean ?? 0) * (0.4 + 0.6 * (out / Math.max(0.01, p.blades.spread)));
        const base: V3 = [cos * out, 0, sin * out];
        const tip: V3 = [cos * (out + lean), h, sin * (out + lean)];
        const w = p.blades.width * pick(lod, 1, 1.5, 1.8);
        s.glow = p.blades.glow ?? 0;
        if (light) {
          s.tri([base[0] - sin * w * 0.5, 0, base[2] + cos * w * 0.5], [base[0] + sin * w * 0.5, 0, base[2] - cos * w * 0.5], tip, p.blades.color, undefined, tipColor);
        } else {
          s.kite(base, tip, w * 1.5, [cos, 0.2, sin], p.blades.color, tipColor, undefined, 0.3);
        }
        if (p.heads && k % p.heads.every === 0) {
          s.glow = p.heads.glow ?? 0;
          if (light) s.chip(p.heads.radius * 1.4, p.heads.color, { p: tip });
          else s.gem(p.heads.radius, p.heads.color, { p: tip, s: [1, p.heads.length / p.heads.radius, 1] });
        }
      }
      s.glow = 0;
    },
  };
}

/* ------------------------------------------------------------------ bottle */

export interface BottleParams {
  height: number;
  body: {
    /** Radius at the ground, at the belly and at the neck. */
    base: number;
    belly: number;
    neck: number;
    /** Share of the height at which the belly sits. Default 0.38. */
    bellyAt?: number;
    color: string;
    /** Alternate bands in this colour. */
    color2?: string;
    sides?: number;
  };
  tuft?: { kind: 'leaves' | 'spikes' | 'ball'; count: number; length: number; width?: number; color: string; tip?: string; glow?: number };
  /** Thorns standing off the body. */
  spikes?: { rows: number; per: number; length: number; color: string };
  /** Side arms that turn upwards (a cactus). */
  arms?: { count: number; at: number; reach: number; rise: number; radius: number };
  sway?: number;
}

/** A bottle or barrel trunk. */
export function bottle(p: BottleParams): PlantShape {
  const tuftRise = p.tuft ? (p.tuft.kind === 'ball' ? p.tuft.length : p.tuft.length * 0.6) : 0;
  return {
    kind: 'bottle',
    height: p.height + tuftRise,
    trunk: Math.max(p.body.base, p.body.belly * 0.9),
    spread: Math.max(p.body.belly, p.tuft ? p.tuft.length * 0.8 : 0, p.arms ? p.arms.reach + p.arms.radius : 0),
    color: p.body.color,
    sway: p.sway ?? 0.15,
    stiff: 2.5,
    build(s, lod, random) {
      const far = lod === SIMPLE;
      const light = lod !== FULL;
      const H = p.height;
      const at = p.body.bellyAt ?? 0.38;
      const rings: [number, number][] = light
        ? [
            [p.body.base, 0],
            [p.body.belly, H * at],
            [p.body.neck, H],
          ]
        : [
            [p.body.base, 0],
            [p.body.belly, H * at],
            [lerp(p.body.belly, p.body.neck, 0.55), H * lerp(at, 1, 0.5)],
            [p.body.neck * 1.12, H * 0.9],
            [p.body.neck, H],
          ];
      const sides = pick(lod, p.body.sides ?? 7, 5, 4);
      const turn = random() * TAU;
      for (let i = 0; i + 1 < rings.length; i++) {
        const color = i % 2 === 1 && p.body.color2 ? p.body.color2 : p.body.color;
        s.cyl(rings[i + 1][0], rings[i][0], rings[i + 1][1] - rings[i][1], sides, shade(color, 0.86), { p: [0, rings[i][1], 0], r: [0, turn, 0] }, false, color);
      }
      s.plate(p.body.neck, sides, shade(p.body.color, 0.7), { p: [0, H, 0], r: [0, turn, 0] });
      if (p.spikes && !light) {
        for (let row = 0; row < p.spikes.rows; row++) {
          const y = H * (0.2 + (0.65 * (row + 0.5)) / p.spikes.rows);
          // Radius of the body at this height, between the belly and whichever end is nearer.
          const r = y < H * at ? lerp(p.body.base, p.body.belly, y / (H * at)) : lerp(p.body.belly, p.body.neck, (y - H * at) / (H * (1 - at)));
          for (let k = 0; k < p.spikes.per; k++) {
            const angle = (k / p.spikes.per) * TAU + row * 0.5;
            const cos = Math.cos(angle);
            const sin = Math.sin(angle);
            const w = p.spikes.length * 0.16;
            s.tri([cos * r * 0.94, y - w, sin * r * 0.94], [cos * r * 0.94, y + w, sin * r * 0.94], [cos * (r + p.spikes.length), y + p.spikes.length * 0.25, sin * (r + p.spikes.length)], p.spikes.color);
          }
        }
      }
      if (p.arms) {
        const count = far ? Math.min(1, p.arms.count) : p.arms.count;
        for (let k = 0; k < count; k++) {
          const angle = (k / p.arms.count) * TAU + 0.6 + random() * 0.5;
          const cos = Math.cos(angle);
          const sin = Math.sin(angle);
          const y = H * (p.arms.at + 0.12 * (k % 2));
          s.tube(
            [
              [cos * p.body.belly * 0.5, y, sin * p.body.belly * 0.5],
              [cos * p.arms.reach, y + p.arms.rise * 0.12, sin * p.arms.reach],
              [cos * p.arms.reach * 1.05, y + p.arms.rise, sin * p.arms.reach * 1.05],
            ],
            [p.arms.radius, p.arms.radius, p.arms.radius * 0.7],
            light ? 3 : 5,
            shade(p.body.color, 0.9),
            p.body.color,
          );
        }
      }
      if (p.tuft) {
        s.glow = p.tuft.glow ?? 0;
        const tipColor = p.tuft.tip ?? `#${shade(p.tuft.color, 1.3).getHexString()}`;
        if (p.tuft.kind === 'ball') {
          if (light) s.gem(p.tuft.length, p.tuft.color, { p: [0, H + p.tuft.length * 0.6, 0] }, tipColor);
          else s.ball(p.tuft.length, 0, p.tuft.color, { p: [0, H + p.tuft.length * 0.6, 0], r: [0, turn, 0] }, tipColor);
        } else {
          const count = far ? Math.min(4, p.tuft.count) : p.tuft.count;
          for (let k = 0; k < count; k++) {
            const angle = (k / count) * TAU + random() * 0.5;
            const cos = Math.cos(angle);
            const sin = Math.sin(angle);
            const L = p.tuft.length * (0.8 + 0.2 * random());
            const w = p.tuft.width ?? L * 0.3;
            const root: V3 = [cos * p.body.neck * 0.4, H, sin * p.body.neck * 0.4];
            const tip: V3 = [cos * L * 0.85, H + L * 0.6, sin * L * 0.85];
            if (p.tuft.kind === 'spikes') {
              if (light) s.tri([root[0] - sin * w * 0.5, H, root[2] + cos * w * 0.5], [root[0] + sin * w * 0.5, H, root[2] - cos * w * 0.5], tip, p.tuft.color, undefined, tipColor);
              else s.shard(root, tip, w, p.tuft.color, tipColor, undefined, 0.25);
            } else if (far) {
              s.tri([root[0] - sin * w * 0.5, H, root[2] + cos * w * 0.5], [root[0] + sin * w * 0.5, H, root[2] - cos * w * 0.5], tip, p.tuft.color, undefined, tipColor);
            } else if (light) {
              s.kite(root, tip, w, UP, p.tuft.color, tipColor, undefined, 0.5);
            } else {
              const mid: V3 = [cos * L * 0.5, H + L * 0.52, sin * L * 0.5];
              s.strip([root, mid, tip], [w * 0.45, w, 0], UP, p.tuft.color, tipColor);
            }
          }
        }
        s.glow = 0;
      }
    },
  };
}

/* ----------------------------------------------------------------- conifer */

export interface ConiferParams {
  height: number;
  trunk: { radius: number; color: string; /** Share of the height with no branches. Default 0.16. */ bare?: number };
  tiers: {
    count: number;
    /** Radius of the lowest tier, and of the top one as a share of it (default 0.3). */
    radius: number;
    taper?: number;
    /** How far a tier's rim hangs below its root, metres. */
    droop?: number;
    color: string;
    /** The upper half of each tier: lighter needles, or snow. */
    color2?: string;
    sides?: number;
    /** Arms of a star-shaped tier (0: round). */
    star?: number;
  };
  /** It grows along the ground towards the front (-Z) instead of up. */
  lie?: boolean;
  /** Lying: its thickness above the ground as a share of its width. Default 0.5. */
  flat?: number;
  sway?: number;
}

/** Flat tiers up a trunk. */
export function conifer(p: ConiferParams): PlantShape {
  const flat = p.flat ?? 0.5;
  return {
    kind: 'conifer',
    height: p.lie ? Math.max(0.3, p.tiers.radius * flat * 1.2) : p.height,
    trunk: p.lie ? p.tiers.radius * 0.5 : p.trunk.radius,
    spread: p.lie ? Math.max(p.tiers.radius, p.height * 0.5) : p.tiers.radius,
    color: p.tiers.color,
    sway: p.sway ?? (p.lie ? 0.1 : 0.3),
    stiff: 2.2,
    build(s, lod, random) {
      const far = lod === SIMPLE;
      const light = lod !== FULL;
      if (p.lie) {
        // Stood up it points along +Y: laid forwards, +Y becomes -Z; its width across the ground stays.
        s.push({ p: [0, p.tiers.radius * flat * 0.3, p.height * 0.5], r: [-Math.PI / 2, 0, 0] });
        s.push({ s: [1, 1, flat] });
      }
      const H = p.height;
      const bare = p.trunk.bare ?? 0.16;
      s.tube(
        [
          [0, 0, 0],
          [0, H * 0.92, 0],
        ],
        [p.trunk.radius, p.trunk.radius * 0.25],
        light ? 3 : 5,
        shade(p.trunk.color, 0.8),
        p.trunk.color,
      );
      const n = far ? Math.min(2, p.tiers.count) : p.tiers.count;
      const yA = H * bare;
      const band = (H - yA) / n;
      const pale = p.tiers.color2 ?? `#${shade(p.tiers.color, 1.3).getHexString()}`;
      for (let i = 0; i < n; i++) {
        const t = n === 1 ? 0 : i / (n - 1);
        const r = p.tiers.radius * lerp(1, p.tiers.taper ?? 0.3, t);
        const y = yA + band * i;
        const droop = (p.tiers.droop ?? 0) * lerp(1, 0.4, t);
        const apex = y + band * (i === n - 1 ? 1 : 1.5);
        const turn = random() * TAU;
        const star = far ? 0 : (p.tiers.star ?? 0);
        if (star > 0) {
          for (let k = 0; k < star * 2; k++) {
            const a0 = (k / (star * 2)) * TAU + turn;
            const a1 = ((k + 1) / (star * 2)) * TAU + turn;
            const r0 = k % 2 === 0 ? r : r * 0.42;
            const r1 = k % 2 === 0 ? r * 0.42 : r;
            s.tri([Math.cos(a0) * r0, y - droop, Math.sin(a0) * r0], [Math.cos(a1) * r1, y - droop, Math.sin(a1) * r1], [0, apex, 0], p.tiers.color, undefined, pale);
          }
        } else if (light) {
          s.cone(r, apex - y + droop, far ? 4 : 5, p.tiers.color, { p: [0, y - droop, 0], r: [0, turn, 0] }, pale);
        } else {
          const sides = p.tiers.sides ?? 7;
          const mid = lerp(y - droop, apex, 0.42);
          s.lathe(
            [
              [r, y - droop],
              [r * 0.5, mid],
            ],
            sides,
            shade(p.tiers.color, 0.9),
            { r: [0, turn, 0] },
            p.tiers.color,
          );
          s.lathe(
            [
              [r * 0.5, mid],
              [0, apex],
            ],
            sides,
            pale,
            { r: [0, turn, 0] },
          );
        }
      }
      if (p.lie) s.pop().pop();
    },
  };
}

/* ------------------------------------------------------------------- coral */

export interface CoralParams {
  height: number;
  stem: { radius: number; color: string; tip?: string; sides?: number };
  branch: {
    /** How many times it forks (1 … 3), and into how many. */
    levels: number;
    per: number;
    /** Radians a branch turns away from its parent. */
    spread: number;
    /** Length and thickness of a branch as a share of its parent's. Default 0.68. */
    shrink?: number;
    /** 0 … 1: how strongly branches turn back up towards the light. */
    lift?: number;
  };
  tips?: { kind: 'bulb' | 'thorn' | 'cup'; size: number; color: string; glow?: number };
  /** Thorns along the branches. */
  thorns?: { count: number; length: number; color: string };
  sway?: number;
}

/** A branching stem. */
export function coral(p: CoralParams): PlantShape {
  const shrink = p.branch.shrink ?? 0.68;
  // Length of the first piece, so that the whole reaches about `height`.
  let reach = 0;
  for (let level = 0; level <= p.branch.levels; level++) reach += Math.pow(shrink, level) * (level === 0 ? 1 : Math.cos(p.branch.spread * 0.75));
  const first = p.height / reach;
  return {
    kind: 'coral',
    height: p.height,
    trunk: p.stem.radius,
    spread: Math.max(p.stem.radius * 2, first * shrink * Math.sin(p.branch.spread) * 1.6),
    color: p.tips?.color ?? p.stem.color,
    sway: p.sway ?? 0.3,
    stiff: 1.8,
    build(s, lod, random) {
      const far = lod === SIMPLE;
      const light = lod !== FULL;
      const sides = light ? 3 : (p.stem.sides ?? 4);
      const levels = far ? Math.min(1, p.branch.levels) : p.branch.levels;
      const per = far ? Math.min(3, p.branch.per) : p.branch.per;
      // A small bush seen near: its twigs are flat strips, two triangles each.
      const twigs = lod === LIGHT && p.stem.radius < 0.1;
      const tipColor = p.stem.tip ?? p.stem.color;
      const dir = new THREE.Vector3();
      const axis = new THREE.Vector3();
      const grow = (x: number, y: number, z: number, dx: number, dy: number, dz: number, length: number, radius: number, level: number): void => {
        const ex = x + dx * length;
        const ey = y + dy * length;
        const ez = z + dz * length;
        const share0 = level / (levels + 1);
        const share1 = (level + 1) / (levels + 1);
        const thin = level === levels ? 0.55 : shrink;
        if (twigs) {
          s.strip([[x, y, z], [ex, ey, ez]], [radius * 2.6, radius * thin * 2.6], [dz, 0.3, -dx], blend(p.stem.color, tipColor, share0), blend(p.stem.color, tipColor, share1));
        } else if (far && p.stem.radius < 0.2) {
          s.strip([[x, y, z], [ex, ey, ez]], [radius * 2.4, radius * thin * 2.4], [dz, 0.3, -dx], blend(p.stem.color, tipColor, share0), blend(p.stem.color, tipColor, share1));
        } else if (light || level === levels) {
          s.tube([[x, y, z], [ex, ey, ez]], [radius, radius * thin], sides, blend(p.stem.color, tipColor, share0), blend(p.stem.color, tipColor, share1));
        } else {
          const kink = length * 0.08;
          s.tube(
            [
              [x, y, z],
              [x + dx * length * 0.5 + (random() - 0.5) * kink, y + dy * length * 0.5, z + dz * length * 0.5 + (random() - 0.5) * kink],
              [ex, ey, ez],
            ],
            [radius, radius * lerp(1, thin, 0.5), radius * thin],
            sides,
            blend(p.stem.color, tipColor, share0),
            blend(p.stem.color, tipColor, share1),
          );
        }
        if (p.thorns && !light) {
          const count = Math.max(1, Math.round(p.thorns.count / (1 + per + (levels > 1 ? per * per : 0))));
          for (let k = 0; k < count; k++) {
            const u = 0.25 + 0.6 * random();
            const angle = random() * TAU;
            const ox = Math.cos(angle);
            const oz = Math.sin(angle);
            const px = x + dx * length * u;
            const py = y + dy * length * u;
            const pz = z + dz * length * u;
            const w = p.thorns.length * 0.18;
            s.tri([px, py - w, pz], [px, py + w, pz], [px + ox * p.thorns.length, py + p.thorns.length * 0.35, pz + oz * p.thorns.length], p.thorns.color);
          }
        }
        if (level < levels) {
          const turn = random() * TAU;
          for (let k = 0; k < per; k++) {
            // A perpendicular to the parent, turned round it; the child leans that way by `spread`.
            dir.set(dx, dy, dz);
            axis.set(Math.abs(dy) > 0.9 ? 1 : 0, Math.abs(dy) > 0.9 ? 0 : 1, 0).cross(dir).normalize();
            axis.applyAxisAngle(dir, (k / per) * TAU + turn + (random() - 0.5) * 0.5);
            dir.applyAxisAngle(axis, p.branch.spread * (0.8 + 0.4 * random()));
            dir.y += p.branch.lift ?? 0.25;
            dir.normalize();
            grow(ex, ey, ez, dir.x, dir.y, dir.z, length * shrink * (0.85 + 0.3 * random()), radius * thin, level + 1);
          }
        } else if (p.tips) {
          s.glow = p.tips.glow ?? 0;
          if (p.tips.kind === 'bulb') {
            if (light) s.chip(p.tips.size * 1.5, p.tips.color, { p: [ex, ey, ez] });
            else s.gem(p.tips.size, p.tips.color, { p: [ex + dx * p.tips.size * 0.6, ey + dy * p.tips.size * 0.6, ez + dz * p.tips.size * 0.6], s: [1, 1.2, 1] });
          } else if (p.tips.kind === 'thorn') {
            const w = radius * thin * 2;
            if (light) s.tri([ex - w, ey, ez], [ex + w, ey, ez], [ex + dx * p.tips.size, ey + dy * p.tips.size, ez + dz * p.tips.size], p.tips.color);
            else s.shard([ex, ey, ez], [ex + dx * p.tips.size, ey + dy * p.tips.size, ez + dz * p.tips.size], w, p.tips.color, undefined, undefined, 0.2);
          } else {
            // A cup: the open mouth of a chimney, lit from inside.
            const q = aim(dx, dy, dz);
            // The mouth glows a little from the light inside it.
            s.glow = (p.tips.glow ?? 0) * 0.3;
            s.cyl(p.tips.size, radius * thin, p.tips.size * 1.3, pick(lod, 5, 4, 3), blend(p.stem.color, tipColor, share1), { p: [ex, ey, ez], q }, false, tipColor);
            s.glow = p.tips.glow ?? 0;
            s.plate(p.tips.size * 0.82, pick(lod, 5, 4, 3), p.tips.color, { p: [ex + dx * p.tips.size * 0.9, ey + dy * p.tips.size * 0.9, ez + dz * p.tips.size * 0.9], q });
          }
          s.glow = 0;
        }
      };
      grow(0, 0, 0, 0, 1, 0, first, p.stem.radius, 0);
    },
  };
}

/* -------------------------------------------------------------------- kelp */

export interface KelpParams {
  height: number;
  stalk: {
    radius: number;
    color: string;
    tip?: string;
    /** Width of its standing wave, metres. */
    wave?: number;
    /** Wind it round its own axis instead: a spiral vine. */
    coil?: { radius: number; turns: number };
  };
  leaves?: { count: number; length: number; width: number; color: string; tip?: string };
  bladders?: { count: number; radius: number; color: string; glow?: number };
  /** It hangs from its root instead of standing on it. */
  hang?: boolean;
  sway?: number;
}

/** A tall wavy stalk with leaves and bladders. */
export function kelp(p: KelpParams): PlantShape {
  return {
    kind: 'kelp',
    height: p.height,
    trunk: p.stalk.radius,
    spread: Math.max(p.stalk.wave ?? 0, p.stalk.coil?.radius ?? 0, p.leaves?.length ?? 0, 0.3),
    color: p.leaves?.color ?? p.stalk.color,
    sway: p.sway ?? 1,
    stiff: 1.4,
    swayBias: 0.1,
    swayMix: [0.7, 0.9, 0.04],
    build(s, lod, random) {
      const far = lod === SIMPLE;
      const light = lod !== FULL;
      const turns = p.stalk.coil?.turns ?? 0;
      const count = Math.max(pick(lod, 9, 6, 4), Math.round(turns * pick(lod, 7, 5, 2)) + 2);
      const sign = p.hang ? -1 : 1;
      const wave = p.stalk.wave ?? 0;
      const turn = random() * TAU;
      const at = (u: number): V3 => {
        if (p.stalk.coil) {
          const grow = Math.min(1, u * 5);
          const angle = u * p.stalk.coil.turns * TAU + turn;
          return [Math.cos(angle) * p.stalk.coil.radius * grow, sign * p.height * u, Math.sin(angle) * p.stalk.coil.radius * grow];
        }
        return [wave * Math.sin(u * Math.PI * 2.3 + turn) * Math.min(1, u * 3), sign * p.height * u, wave * 0.6 * Math.sin(u * Math.PI * 1.7 + turn * 2) * Math.min(1, u * 3)];
      };
      const points: V3[] = [];
      const radii: number[] = [];
      for (let j = 0; j < count; j++) {
        const u = j / (count - 1);
        points.push(at(u));
        radii.push(p.stalk.radius * (1 - 0.65 * u));
      }
      s.tube(points, radii, light ? 3 : 4, p.stalk.color, p.stalk.tip ?? `#${shade(p.stalk.color, 1.3).getHexString()}`, { flex: [0, 1], phase: [0, 4.2] });
      const nodes = Math.max(p.leaves?.count ?? 0, p.bladders?.count ?? 0);
      for (let k = 0; k < nodes; k++) {
        const u = (k + 1) / (nodes + 1);
        const [x, y, z] = at(u);
        const angle = k * 2.399963 + turn;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const flex = Math.min(1, u + 0.12);
        const phase = u * 4.2 + 0.5;
        if (p.leaves && k < p.leaves.count && !far) {
          const L = p.leaves.length * (0.75 + 0.25 * random());
          s.kite([x, y, z], [x + cos * L, y + sign * L * 0.25, z + sin * L], p.leaves.width, UP, p.leaves.color, p.leaves.tip ?? `#${shade(p.leaves.color, 1.3).getHexString()}`, {
            flex: [u, flex],
            phase: [u * 4.2, phase],
          });
        }
        if (p.bladders && k < p.bladders.count && (!far || k % 2 === 0)) {
          s.glow = p.bladders.glow ?? 0;
          const before = s.sway;
          // A bladder rides the stalk where it is tied: one flex for the whole of it.
          s.sway = 0;
          const r = p.bladders.radius * (0.8 + 0.4 * random());
          s.push({ p: [x - cos * r * 0.9, y, z - sin * r * 0.9] });
          if (light) s.chip(r * 1.5, p.bladders.color);
          else s.gem(r, p.bladders.color, { s: [1, 1.3, 1] });
          s.pop();
          s.sway = before;
          s.glow = 0;
        }
      }
    },
  };
}

/* ------------------------------------------------------------------- flake */

export interface FlakeParams {
  height: number;
  trunk: { radius: number; color: string };
  star: {
    arms: number;
    radius: number;
    /** Thickness of an arm at its waist. */
    width: number;
    color: string;
    tip?: string;
    /** Pairs of side barbs on each arm (0 … 2). */
    barbs?: number;
    glow?: number;
    /** 'upright': one star standing on the stem, facing the front. 'level': stars lying flat, tier on tier. */
    plane?: 'upright' | 'level';
    tiers?: number;
  };
  sway?: number;
}

/** A flat many-armed star on a stem. */
export function flake(p: FlakeParams): PlantShape {
  const level = p.star.plane === 'level';
  return {
    kind: 'flake',
    height: p.height,
    trunk: p.trunk.radius,
    spread: p.star.radius,
    color: p.star.color,
    sway: p.sway ?? 0.12,
    stiff: 2.2,
    build(s, lod, random) {
      const far = lod === SIMPLE;
      const light = lod !== FULL;
      const H = p.height;
      const tip = p.star.tip ?? `#${shade(p.star.color, 1.3).getHexString()}`;
      const stemTop = level ? H * 0.96 : H - p.star.radius;
      s.tube(
        [
          [0, 0, 0],
          [0, stemTop, 0],
        ],
        [p.trunk.radius, p.trunk.radius * 0.55],
        light ? 3 : 5,
        shade(p.trunk.color, 0.82),
        p.trunk.color,
      );
      const star = (cy: number, R: number, turn: number): void => {
        s.glow = p.star.glow ?? 0;
        for (let k = 0; k < p.star.arms; k++) {
          const angle = (k / p.star.arms) * TAU + turn;
          const cos = Math.cos(angle);
          const sin = Math.sin(angle);
          // In the star's own plane: u along the arm, v across it.
          const point = (u: number, v: number): V3 => (level ? [(cos * u - sin * v) * R, cy - u * u * R * 0.12, (sin * u + cos * v) * R] : [(cos * u - sin * v) * R, cy + (sin * u + cos * v) * R, 0]);
          if (far) {
            if (k % 2 === 0 || p.star.arms <= 4) {
              const w = (p.star.width / R) * 0.9;
              s.tri(point(0, -w), point(0, w), point(1, 0), p.star.color, undefined, tip);
            }
            continue;
          }
          if (light) s.kite(point(0, 0), point(1, 0), p.star.width * 1.3, level ? UP : [0, 0, 1], p.star.color, tip, undefined, 0.22);
          else s.shard(point(0, 0), point(1, 0), p.star.width, p.star.color, tip, undefined, 0.22);
          const barbs = light ? Math.min(1, p.star.barbs ?? 1) : (p.star.barbs ?? 1);
          for (let b = 0; b < barbs; b++) {
            const u = 0.45 + 0.27 * b;
            const reach = 0.3 - 0.09 * b;
            const w = (p.star.width / R) * 0.5;
            for (const side of [-1, 1]) {
              s.tri(point(u - w, 0), point(u + w, 0), point(u + reach * 0.62, side * reach * 0.8), p.star.color, undefined, tip);
            }
          }
        }
        s.glow = 0;
      };
      if (level) {
        const tiers = far ? Math.min(2, p.star.tiers ?? 3) : (p.star.tiers ?? 3);
        for (let i = 0; i < tiers; i++) {
          const t = tiers === 1 ? 0 : i / (tiers - 1);
          star(H * lerp(0.34, 0.96, t), p.star.radius * lerp(1, 0.38, t), random() * TAU);
        }
      } else {
        star(H - p.star.radius, p.star.radius, Math.PI / 2);
      }
    },
  };
}

/* ------------------------------------------------------------------- mound */

export interface MoundParams {
  lumps: {
    count: number;
    radius: number;
    height: number;
    color: string;
    /** The crown of each cushion (default: lighter). */
    color2?: string;
    /** Flat-topped and wider above than below: an anvil. */
    flat?: boolean;
    glow?: number;
  };
  /** Radius the smaller cushions sit within. */
  spread: number;
  sprigs?: { count: number; height: number; color: string; glow?: number };
  sway?: number;
}

/** Low cushions of moss. */
export function mound(p: MoundParams): PlantShape {
  return {
    kind: 'mound',
    height: p.lumps.height + (p.sprigs?.height ?? 0),
    trunk: p.lumps.radius * 0.6,
    spread: p.spread + p.lumps.radius * 0.6,
    color: p.lumps.color,
    sway: p.sway ?? 0.2,
    stiff: 1.2,
    build(s, lod, random) {
      const far = lod === SIMPLE;
      const light = lod !== FULL;
      const crown = p.lumps.color2 ?? `#${shade(p.lumps.color, 1.3).getHexString()}`;
      const lump = (x: number, z: number, scale: number, plain = false): void => {
        const r = p.lumps.radius * scale;
        const h = p.lumps.height * scale;
        const sides = plain ? 4 : pick(lod, 6, 5, 5);
        s.glow = p.lumps.glow ?? 0;
        if (p.lumps.flat) {
          s.cyl(r, r * 0.66, h, sides, shade(p.lumps.color, 0.85), { p: [x, 0, z], r: [0, random() * TAU, 0] }, false, p.lumps.color);
          s.plate(r, sides, crown, { p: [x, h, z] });
        } else {
          s.lathe(
            far || plain
              ? [
                  [r, 0],
                  [0, h],
                ]
              : [
                  [r, 0],
                  [r * 0.66, h * 0.72],
                  [0, h],
                ],
            sides,
            p.lumps.color,
            { p: [x, 0, z], r: [0, random() * TAU, 0] },
            crown,
          );
        }
        s.glow = 0;
      };
      if (far) {
        lump(0, 0, 1 + (p.spread / Math.max(0.01, p.lumps.radius)) * 0.5);
        return;
      }
      lump(0, 0, 1);
      const lumps = light ? Math.min(3, p.lumps.count) : p.lumps.count;
      for (let k = 1; k < lumps; k++) {
        const angle = (k / (lumps - 1)) * TAU + random() * 0.8;
        const out = p.spread * (0.6 + 0.4 * random());
        lump(Math.cos(angle) * out, Math.sin(angle) * out, 0.45 + 0.35 * random(), light);
      }
      if (p.sprigs) {
        s.glow = p.sprigs.glow ?? 0;
        const sprigs = light ? Math.min(3, p.sprigs.count) : p.sprigs.count;
        for (let k = 0; k < sprigs; k++) {
          const angle = random() * TAU;
          const out = p.spread * random();
          const x = Math.cos(angle) * out;
          const z = Math.sin(angle) * out;
          const w = p.sprigs.height * 0.14;
          s.tri([x - w, p.lumps.height * 0.5, z], [x + w, p.lumps.height * 0.5, z], [x, p.lumps.height * 0.5 + p.sprigs.height, z], p.sprigs.color);
        }
        s.glow = 0;
      }
    },
  };
}

export type { Tone };
