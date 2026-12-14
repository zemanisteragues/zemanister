/**
 * Geometry tools for the comms array.
 *
 * The array is built as a handful of large merged meshes (one lit, one for the ground markings,
 * one self-lit) instead of one mesh per prop, which is what keeps a place with a dozen dishes,
 * a lattice mast and eight consoles inside its draw-call budget. The prop kit merges per prop
 * with the same idea but keeps its builder private, so this is a local equivalent that paints
 * with the same palette and the same shared materials. That sameness is what lets the still
 * parts of the kit props that stand in the array be copied into these meshes too (`merge`),
 * and look as they did.
 */
import * as THREE from 'three';
import { glow, mat } from '../../materials';
import type { ColliderSpec } from '../../props';

export type V3 = readonly [number, number, number];

/** A palette hex string, a ready (possibly HDR) linear colour, or null to keep a geometry's own colours. */
export type Tint = string | THREE.Color | null;

/** Transform of one part: position, XYZ euler (or quaternion), scale. */
export interface Xf {
  p?: V3;
  r?: V3;
  q?: THREE.Quaternion;
  s?: V3 | number;
}

/** Where something stands inside the zone: a spot on the ground and the way its front (-Z) faces. */
export interface Frame {
  x: number;
  z: number;
  heading: number;
}

export const TAU = Math.PI * 2;
export const HALF_PI = Math.PI / 2;

const _m = new THREE.Matrix4();
const _local = new THREE.Matrix4();
const _n = new THREE.Matrix3();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

function matrixOf(xf: Xf, target: THREE.Matrix4): THREE.Matrix4 {
  if (xf.p) _p.set(xf.p[0], xf.p[1], xf.p[2]);
  else _p.set(0, 0, 0);
  if (xf.q) _q.copy(xf.q);
  else if (xf.r) _q.setFromEuler(_e.set(xf.r[0], xf.r[1], xf.r[2]));
  else _q.identity();
  if (xf.s === undefined) _s.set(1, 1, 1);
  else if (typeof xf.s === 'number') _s.setScalar(xf.s);
  else _s.set(xf.s[0], xf.s[1], xf.s[2]);
  return target.compose(_p, _q, _s);
}

/** A colour brighter than the palette entry: above 1 it is HDR and blooms (see materials.ts). */
export function hdr(color: string, intensity: number): THREE.Color {
  return new THREE.Color(color).multiplyScalar(intensity);
}

/** Point (lx, lz) of a frame in the coordinates the frame itself is given in. */
export function fromFrame(frame: Frame, lx: number, lz: number): [number, number] {
  const cos = Math.cos(frame.heading);
  const sin = Math.sin(frame.heading);
  return [frame.x + lx * cos + lz * sin, frame.z - lx * sin + lz * cos];
}

/** Merges many small parts into one vertex-coloured geometry: a whole structure in one draw call. */
export class Sculpt {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly idx: number[] = [];
  private readonly stack: THREE.Matrix4[] = [new THREE.Matrix4()];

  /** Everything added until the matching `pop` is placed inside this transform. */
  push(xf: Xf): this {
    this.stack.push(this.stack[this.stack.length - 1].clone().multiply(matrixOf(xf, _local)));
    return this;
  }

  /** `push` for something standing on the ground at a frame. */
  at(frame: Frame, y = 0): this {
    return this.push({ p: [frame.x, y, frame.z], r: [0, frame.heading, 0] });
  }

  pop(): this {
    if (this.stack.length > 1) this.stack.pop();
    return this;
  }

  /** Adds (and disposes) a geometry. `flip` turns its faces inside out. */
  add(geometry: THREE.BufferGeometry, tint: Tint, xf?: Xf, flip = false): this {
    _m.copy(this.stack[this.stack.length - 1]);
    if (xf) _m.multiply(matrixOf(xf, _local));
    this.pour(geometry, tint, flip);
    geometry.dispose();
    return this;
  }

  /**
   * Copies in a geometry that is somebody else's (a part from the kit's shared cache, standing
   * in the world as a kit prop) and leaves it whole, where `add` would dispose it. `matrix`
   * places it inside the current transform; `tint` is as for `add`.
   */
  merge(geometry: THREE.BufferGeometry, tint: Tint, matrix: THREE.Matrix4): this {
    _m.copy(this.stack[this.stack.length - 1]).multiply(matrix);
    return this.pour(geometry, tint, false);
  }

  /** Copy a geometry in through `_m`, which the caller has just set. */
  private pour(geometry: THREE.BufferGeometry, tint: Tint, flip: boolean): this {
    _n.getNormalMatrix(_m);
    const reverse = _m.determinant() < 0 !== flip;
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const own = tint === null ? geometry.getAttribute('color') : undefined;
    if (tint === null) _c.set('#ffffff');
    else if (typeof tint === 'string') _c.set(tint);
    else _c.copy(tint);
    const base = this.pos.length / 3;
    for (let i = 0; i < position.count; i++) {
      _v.fromBufferAttribute(position, i).applyMatrix4(_m);
      this.pos.push(_v.x, _v.y, _v.z);
      if (normal) {
        _v.fromBufferAttribute(normal, i).applyMatrix3(_n).normalize();
        if (flip) _v.negate();
      } else {
        _v.set(0, 1, 0);
      }
      this.nor.push(_v.x, _v.y, _v.z);
      if (own) this.col.push(own.getX(i), own.getY(i), own.getZ(i));
      else this.col.push(_c.r, _c.g, _c.b);
    }
    const index = geometry.getIndex();
    const count = index ? index.count : position.count;
    for (let i = 0; i + 2 < count; i += 3) {
      const a = base + (index ? index.getX(i) : i);
      const b = base + (index ? index.getX(i + 1) : i + 1);
      const c = base + (index ? index.getX(i + 2) : i + 2);
      if (reverse) this.idx.push(a, c, b);
      else this.idx.push(a, b, c);
    }
    return this;
  }

  box(w: number, h: number, d: number, tint: Tint, xf?: Xf): this {
    return this.add(new THREE.BoxGeometry(w, h, d), tint, xf);
  }

  /** Upright cylinder / frustum whose facets (not edges) face ±Z. */
  cyl(rTop: number, rBottom: number, h: number, sides: number, tint: Tint, xf?: Xf, open = false): this {
    return this.add(new THREE.CylinderGeometry(rTop, rBottom, h, sides, 1, open, Math.PI / sides), tint, xf);
  }

  /**
   * Surface of revolution about +Y from [radius, y] points. A profile running outwards and
   * upwards gives the outside of a bowl; `flip` gives its inside.
   */
  lathe(profile: readonly (readonly [number, number])[], sides: number, tint: Tint, xf?: Xf, flip = false): this {
    return this.add(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), sides), tint, xf, flip);
  }

  torus(radius: number, tube: number, tubeSides: number, around: number, tint: Tint, xf?: Xf): this {
    return this.add(new THREE.TorusGeometry(radius, tube, tubeSides, around), tint, xf);
  }

  /** Extruded outline of [x, y] points, `depth` along Z and centred on it. */
  prism(outline: readonly (readonly [number, number])[], depth: number, tint: Tint, xf?: Xf): this {
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, steps: 1 });
    geometry.translate(0, 0, -depth / 2);
    return this.add(geometry, tint, xf);
  }

  /** Flat ring sector in the XZ plane at height `y`, facing up. Angle 0 is +X, a quarter turn is -Z. */
  sector(r0: number, r1: number, from: number, to: number, tint: Tint, y = 0, steps?: number): this {
    const segments = steps ?? Math.max(1, Math.ceil(((to - from) / TAU) * 32));
    return this.add(new THREE.RingGeometry(r0, r1, segments, 1, from, to - from), tint, { p: [0, y, 0], r: [-HALF_PI, 0, 0] });
  }

  /** A box running from `a` to `b` with cross-section `w` × `d`. */
  beam(a: V3, b: V3, w: number, d: number, tint: Tint): this {
    _a.set(a[0], a[1], a[2]);
    _b.set(b[0], b[1], b[2]);
    const length = _a.distanceTo(_b);
    if (length < 1e-5) return this;
    const q = new THREE.Quaternion().setFromUnitVectors(UP, _b.sub(_a).normalize());
    return this.box(w, length, d, tint, { p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], q });
  }

  /**
   * A flat strip lying on the ground from (x0, z0) to (x1, z1): `width` across, `height` tall.
   * Unlike `beam` its faces stay level and upright whatever way it runs.
   */
  strip(x0: number, z0: number, x1: number, z1: number, width: number, height: number, tint: Tint, y = 0): this {
    const length = Math.hypot(x1 - x0, z1 - z0);
    if (length < 1e-5) return this;
    return this.box(width, height, length, tint, {
      p: [(x0 + x1) / 2, y + height / 2, (z0 + z1) / 2],
      r: [0, Math.atan2(x1 - x0, z1 - z0), 0],
    });
  }

  /** Multiply every vertex colour by `f(x, y, z)`: gradients for additive beams and pools. */
  fade(f: (x: number, y: number, z: number) => number): this {
    for (let i = 0; i < this.pos.length; i += 3) {
      const k = f(this.pos[i], this.pos[i + 1], this.pos[i + 2]);
      this.col[i] *= k;
      this.col[i + 1] *= k;
      this.col[i + 2] *= k;
    }
    return this;
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geometry.setIndex(this.idx);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  }
}

/**
 * Collision shapes collected next to the visuals, in the same coordinates, in the form the kit's
 * `addStaticColliders` reads from a prop.
 */
export class Solids {
  readonly specs: ColliderSpec[] = [];

  box(hx: number, hy: number, hz: number, at: V3, frame?: Frame): this {
    this.specs.push({ shape: 'box', half: [hx, hy, hz], at: place(at, frame), rot: frame ? [0, frame.heading, 0] : undefined });
    return this;
  }

  cyl(halfHeight: number, radius: number, at: V3, frame?: Frame): this {
    this.specs.push({ shape: 'cylinder', halfHeight, radius, at: place(at, frame) });
    return this;
  }

  ball(radius: number, at: V3, frame?: Frame): this {
    this.specs.push({ shape: 'ball', radius, at: place(at, frame) });
    return this;
  }

  /** Convex hull of [x, y, z, …] points given in `frame`. */
  hull(points: readonly number[], frame?: Frame): this {
    const out: number[] = [];
    for (let i = 0; i < points.length; i += 3) out.push(...place([points[i], points[i + 1], points[i + 2]], frame));
    this.specs.push({ shape: 'hull', points: out });
    return this;
  }
}

function place(at: V3, frame?: Frame): V3 {
  if (!frame) return at;
  const [x, z] = fromFrame(frame, at[0], at[2]);
  return [x, at[1], z];
}

/** The lit material every painted part shares: the kit's `mat()` with per-vertex colour. */
export function paintMaterial(): THREE.MeshStandardMaterial {
  const material = mat('#ffffff').clone();
  material.vertexColors = true;
  return material;
}

/** Self-lit material whose brightness comes from (HDR) vertex colours. */
export function lightMaterial(): THREE.MeshBasicMaterial {
  const material = glow('#ffffff', 1).clone();
  material.vertexColors = true;
  return material;
}
