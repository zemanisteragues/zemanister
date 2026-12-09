/**
 * The canyon's own rock: layered sandstone built as stacked prisms in the colours the terrain
 * paints its strata with, so a pier or a shoulder reads as a piece of the wall it stands by.
 *
 * Every shape is convex and is given a collider of the same outline (a convex hull, or a box
 * for the slabs of the arch), so what stops the rover is what is drawn.
 */
import * as THREE from 'three';
import { WORLDS } from '../../../config';
import { propMeta, type PropLike, type RockTones, type Sculpt } from '../../props';

const G = WORLDS.mars.ground;

/** Kit rocks painted for Mars (`makeRock({ tones })`). */
export const MARS_TONES: RockTones = { base: G.rock, dark: G.rockDark, dust: G.groundLight };
/** A paler set, for variety among the dressing boulders. */
export const MARS_TONES_PALE: RockTones = { base: G.ground, dark: G.rock, dust: G.groundLight };

/** Strata, darkest bands first. */
const BANDS: readonly string[] = [G.rockDark, G.rock, G.crater, G.ground, G.rock, G.peak];
const DUST = G.groundLight;

type V3 = readonly [number, number, number];
export type Outline = readonly (readonly [number, number])[];

/** A convex hull collider to be: points about `at`. */
export interface HullSpec {
  at: V3;
  points: Float32Array;
}

/** Small deterministic generator (mulberry32). */
export function rng(seed: number): () => number {
  let a = (Math.imul(seed | 0, 2654435761) ^ 0x9e3779b9) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const _tint = new THREE.Color();
const _other = new THREE.Color();

function shade(color: string, k: number, towards?: string, share = 0): string {
  _tint.set(color);
  if (towards) _tint.lerp(_other.set(towards), share);
  _tint.multiplyScalar(k);
  return `#${_tint.getHexString()}`;
}

export interface StrataOptions {
  seed: number;
  /** Thickness of one band, metres. Default 0.85. */
  band?: number;
  /** How much narrower the top is than the foot, 0 … 1. Default 0.14. */
  taper?: number;
  /** How far the top leans from the foot, metres [x, z]. */
  lean?: readonly [number, number];
  /** Metres the foot is sunk below `y0` (it stands on a slope, or in a wall). Default 0.4. */
  sink?: number;
}

/**
 * A block of layered rock: the convex `outline` ([x, z], world space, either way round)
 * standing from `y0` up to `y0 + height`, band on band, each a little in or out of the one
 * below so the edges catch the light as ledges. Returns the hull that matches it.
 */
export function strata(s: Sculpt, outline: Outline, y0: number, height: number, opts: StrataOptions): HullSpec {
  const rand = rng(opts.seed);
  const n = outline.length;
  let cx = 0;
  let cz = 0;
  for (const [x, z] of outline) {
    cx += x / n;
    cz += z / n;
  }
  // Wound so that the side faces look outwards whichever way the outline was given.
  let turn = 0;
  for (let j = 0; j < n; j++) {
    const a = outline[j];
    const b = outline[(j + 1) % n];
    turn += (a[1] - cz) * (b[0] - cx) - (a[0] - cx) * (b[1] - cz);
  }
  const ring = turn > 0 ? outline : [...outline].reverse();

  const layers = Math.max(2, Math.round(height / (opts.band ?? 0.85)));
  const taper = opts.taper ?? 0.14;
  const lean = opts.lean ?? [0, 0];
  const sink = opts.sink ?? 0.4;
  const first = Math.floor(rand() * BANDS.length);
  const hull: number[] = [];
  let y = y0 - sink;
  for (let k = 0; k < layers; k++) {
    const t0 = k / layers;
    const t1 = (k + 1) / layers;
    // Band heights wander a little, so no two blocks show the same ruling.
    const top = k === layers - 1 ? y0 + height : y0 + height * (t1 + (rand() - 0.5) * (0.35 / layers));
    const scale = 1 - taper * t0 + (k % 2 === 0 ? 0.035 : -0.035) * (k === 0 ? 0 : 1) + (rand() - 0.5) * 0.03;
    const ox = cx + lean[0] * t0;
    const oz = cz + lean[1] * t0;
    const tone = shade(BANDS[(first + k) % BANDS.length], 0.92 + rand() * 0.16);
    const cap = k === layers - 1 ? shade(tone, 1.06, DUST, 0.55) : shade(tone, 1.04, DUST, 0.28);
    for (let j = 0; j < n; j++) {
      const a = ring[j];
      const b = ring[(j + 1) % n];
      const ax = ox + (a[0] - cx) * scale;
      const az = oz + (a[1] - cz) * scale;
      const bx = ox + (b[0] - cx) * scale;
      const bz = oz + (b[1] - cz) * scale;
      s.quad([ax, y, az], [bx, y, bz], [bx, top, bz], [ax, top, az], tone);
      s.tri([ox, top, oz], [ax, top, az], [bx, top, bz], cap);
      // Every ring goes into the hull: the collider is the envelope of all the bands.
      hull.push(ax - cx, y - y0, az - cz, ax - cx, top - y0, az - cz);
    }
    y = top;
  }
  return { at: [cx, y0, cz], points: new Float32Array(hull) };
}

/** A box collider to be. */
export interface BoxSpec {
  at: V3;
  half: V3;
  rotation: { x: number; y: number; z: number; w: number };
}

/**
 * The lintel of a natural arch: slabs laid along a shallow arc across the course, from one pier
 * to the other. `pose` is the course where it stands; the arc spans `half` either side of the
 * line at `spring` above `floor` and rises `rise` more in the middle. Returns one box per slab.
 */
export function lintel(
  s: Sculpt,
  pose: { x: number; z: number; tx: number; tz: number },
  floor: number,
  opts: { half: number; spring: number; rise: number; depth: number; thick: number; seed: number },
): BoxSpec[] {
  const rand = rng(opts.seed);
  const slabs = 7;
  // Local +X is the driver's right, as for any prop turned to face along the course.
  const yaw = Math.atan2(-pose.tx, -pose.tz);
  const boxes: BoxSpec[] = [];
  const first = Math.floor(rand() * BANDS.length);
  for (let i = 0; i < slabs; i++) {
    const u0 = -1 + (2 * i) / slabs;
    const u1 = -1 + (2 * (i + 1)) / slabs;
    const um = (u0 + u1) / 2;
    const side = um * opts.half;
    // A parabola: highest in the middle, coming down on to the piers.
    const y = floor + opts.spring + opts.rise * (1 - um * um);
    const slope = (-2 * um * opts.rise) / opts.half;
    const width = ((u1 - u0) * opts.half) / Math.cos(Math.atan(slope)) + 0.7;
    const thick = opts.thick * (0.85 + rand() * 0.35) * (1 + 0.25 * Math.abs(um));
    const depth = opts.depth * (0.82 + rand() * 0.3);
    const x = pose.x - pose.tz * side;
    const z = pose.z + pose.tx * side;
    // The slab's long axis lies across the course and follows the arc.
    const roll = Math.atan(slope);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, roll, 'YXZ'));
    const lower = shade(BANDS[(first + i) % BANDS.length], 0.9 + rand() * 0.14);
    const upper = shade(BANDS[(first + i + 3) % BANDS.length], 1.02, DUST, 0.4);
    s.push({ p: [x, y + thick / 2, z], q });
    s.box(width, thick * 0.62, depth, lower, { p: [0, -thick * 0.19, 0] });
    s.box(width * 0.94, thick * 0.38, depth * 0.9, upper, { p: [0, thick * 0.31, 0] });
    s.pop();
    boxes.push({ at: [x, y + thick / 2, z], half: [width / 2, thick / 2, depth / 2], rotation: { x: q.x, y: q.y, z: q.z, w: q.w } });
  }
  return boxes;
}

/**
 * How far a kit prop turned to `heading` reaches from its origin in the direction (dx, dz):
 * the furthest point of the colliders it stands on. Used to set a rock exactly against a line.
 */
export function reachOf(prop: PropLike, heading: number, dx: number, dz: number): number {
  const object = prop instanceof THREE.Object3D ? prop : prop.object;
  const meta = propMeta(object);
  if (!meta) return 0;
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  let best = 0;
  for (const spec of meta.fixed ?? meta.colliders) {
    if (spec.shape !== 'hull') continue;
    const points = spec.points;
    for (let i = 0; i < points.length; i += 3) {
      const x = points[i] * cos + points[i + 2] * sin;
      const z = -points[i] * sin + points[i + 2] * cos;
      best = Math.max(best, x * dx + z * dz);
    }
  }
  return best;
}
