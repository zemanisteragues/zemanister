/**
 * Geometry merger for Touchdown Base: every one-off structure of the camp becomes part of ONE
 * vertex-coloured geometry per material, so habitats, tanks, the mast, signs, lamps and the
 * pad's paint are a handful of draw calls between them. Same idea and call shapes as the
 * sculpting helper inside the prop kit, with two things the camp needs on top: flat paint
 * laid out by compass bearing, and `dust`, which settles the colour of the ground on
 * everything standing on it.
 */
import * as THREE from 'three';

export type V3 = readonly [number, number, number];

/** Transform of one part: position, XYZ euler (or quaternion), scale. */
export interface Xf {
  p?: V3;
  r?: V3;
  q?: THREE.Quaternion;
  s?: V3 | number;
}

export const TAU = Math.PI * 2;
export const HALF_PI = Math.PI / 2;
const UP = new THREE.Vector3(0, 1, 0);

const _xm = new THREE.Matrix4();
const _xp = new THREE.Vector3();
const _xq = new THREE.Quaternion();
const _xs = new THREE.Vector3();
const _xe = new THREE.Euler();
const _sm = new THREE.Matrix4();
const _sn = new THREE.Matrix3();
const _sv = new THREE.Vector3();
const _sc = new THREE.Color();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();

function matrixOf(xf: Xf): THREE.Matrix4 {
  if (xf.p) _xp.set(xf.p[0], xf.p[1], xf.p[2]);
  else _xp.set(0, 0, 0);
  if (xf.q) _xq.copy(xf.q);
  else if (xf.r) _xq.setFromEuler(_xe.set(xf.r[0], xf.r[1], xf.r[2]));
  else _xq.identity();
  if (xf.s === undefined) _xs.set(1, 1, 1);
  else if (typeof xf.s === 'number') _xs.setScalar(xf.s);
  else _xs.set(xf.s[0], xf.s[1], xf.s[2]);
  return _xm.compose(_xp, _xq, _xs);
}

/**
 * A colour brighter than display white, for parts that go into a glow mesh: the returned
 * string is understood by every `Sculpt` method. Bloom starts just under 1 on the largest channel.
 */
export function hdr(color: string, gain: number): string {
  return `${color}*${gain}`;
}

/** Linear RGB of a colour string, honouring the `hdr()` gain suffix. */
export function tintOf(color: string, target: THREE.Color): THREE.Color {
  const star = color.indexOf('*');
  if (star < 0) return target.set(color);
  return target.set(color.slice(0, star)).multiplyScalar(Number(color.slice(star + 1)));
}

export class Sculpt {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly idx: number[] = [];
  private readonly stack: THREE.Matrix4[] = [new THREE.Matrix4()];

  /** Triangles added so far. */
  get triangles(): number {
    return this.idx.length / 3;
  }

  /** Vertices added so far: two of these mark a range for `dust` to leave clean. */
  get vertices(): number {
    return this.pos.length / 3;
  }

  /** Everything added until the matching `pop` is placed inside this transform. */
  push(xf: Xf): this {
    this.stack.push(this.stack[this.stack.length - 1].clone().multiply(matrixOf(xf)));
    return this;
  }

  /** `push` for something standing on the ground at (x, z) and turned to `heading`. */
  pushAt(x: number, z: number, heading = 0, y = 0): this {
    return this.push({ p: [x, y, z], r: [0, heading, 0] });
  }

  pop(): this {
    if (this.stack.length > 1) this.stack.pop();
    return this;
  }

  /**
   * Add a geometry, which is consumed (disposed) unless `keep`. `color` null keeps its own
   * vertex colours; `xf` may also be a ready-made matrix; `flip` turns its faces inside out.
   */
  add(geometry: THREE.BufferGeometry, color: string | null, xf?: Xf | THREE.Matrix4, flip = false, keep = false): this {
    _sm.copy(this.stack[this.stack.length - 1]);
    if (xf instanceof THREE.Matrix4) _sm.multiply(xf);
    else if (xf) _sm.multiply(matrixOf(xf));
    _sn.getNormalMatrix(_sm);
    const reverse = _sm.determinant() < 0 !== flip;
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const own = color === null ? geometry.getAttribute('color') : undefined;
    if (color !== null) tintOf(color, _sc);
    else _sc.set('#ffffff');
    const base = this.pos.length / 3;
    for (let i = 0; i < position.count; i++) {
      _sv.fromBufferAttribute(position, i).applyMatrix4(_sm);
      this.pos.push(_sv.x, _sv.y, _sv.z);
      if (normal) {
        _sv.fromBufferAttribute(normal, i).applyMatrix3(_sn).normalize();
        if (flip) _sv.negate();
      } else {
        _sv.set(0, 1, 0);
      }
      this.nor.push(_sv.x, _sv.y, _sv.z);
      if (own) this.col.push(own.getX(i), own.getY(i), own.getZ(i));
      else this.col.push(_sc.r, _sc.g, _sc.b);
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
    if (!keep) geometry.dispose();
    return this;
  }

  box(w: number, h: number, d: number, color: string, xf?: Xf): this {
    return this.add(new THREE.BoxGeometry(w, h, d), color, xf);
  }

  /** Upright cylinder / frustum. Facets (not edges) face ±Z, so flat things can sit on them. */
  cyl(rTop: number, rBottom: number, h: number, sides: number, color: string, xf?: Xf, open = false): this {
    return this.add(new THREE.CylinderGeometry(rTop, rBottom, h, sides, 1, open, Math.PI / sides), color, xf);
  }

  /**
   * Part of an upright cylinder wall, open at both ends: `span` radians of it starting at
   * `from`, where 0 faces +Z and a quarter turn faces +X. A barrel vault is half of one, laid down.
   */
  wall(radius: number, h: number, sides: number, color: string, from: number, span: number, xf?: Xf, flip = false): this {
    return this.add(new THREE.CylinderGeometry(radius, radius, h, sides, 1, true, from, span), color, xf, flip);
  }

  /** Sphere, or the band of it between two polar angles (0 = top, π = bottom). */
  ball(r: number, around: number, rows: number, color: string, xf?: Xf, from = 0, span = Math.PI): this {
    return this.add(new THREE.SphereGeometry(r, around, rows, 0, TAU, from, span), color, xf);
  }

  /** A slice of a sphere: `phi` radians round the vertical axis from `phiFrom`, between two polar angles. */
  dome(r: number, around: number, rows: number, color: string, phiFrom: number, phi: number, from: number, span: number, xf?: Xf): this {
    return this.add(new THREE.SphereGeometry(r, around, rows, phiFrom, phi, from, span), color, xf);
  }

  /** Surface of revolution about +Y from [radius, y] points (outwards and upwards = outside of a bowl). */
  lathe(profile: readonly (readonly [number, number])[], sides: number, color: string, xf?: Xf, flip = false): this {
    const points = profile.map(([r, y]) => new THREE.Vector2(r, y));
    return this.add(new THREE.LatheGeometry(points, sides), color, xf, flip);
  }

  torus(radius: number, tube: number, tubeSides: number, around: number, color: string, xf?: Xf, arc = TAU): this {
    return this.add(new THREE.TorusGeometry(radius, tube, tubeSides, around, arc), color, xf);
  }

  /** Extruded outline: [x, y] points (counter-clockwise), `depth` along Z, centred on Z. */
  prism(outline: readonly (readonly [number, number])[], depth: number, color: string, xf?: Xf): this {
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, steps: 1 });
    geometry.translate(0, 0, -depth / 2);
    return this.add(geometry, color, xf);
  }

  /** A box running from `a` to `b` with cross-section `w` × `d`. */
  beam(a: V3, b: V3, w: number, d: number, color: string): this {
    _a.set(a[0], a[1], a[2]);
    _b.set(b[0], b[1], b[2]);
    const length = _a.distanceTo(_b);
    if (length < 1e-5) return this;
    _c.subVectors(_b, _a).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(UP, _c);
    return this.box(w, length, d, color, { p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], q });
  }

  /** A round bar from `a` to `b`. */
  rod(a: V3, b: V3, radius: number, sides: number, color: string): this {
    _a.set(a[0], a[1], a[2]);
    _b.set(b[0], b[1], b[2]);
    const length = _a.distanceTo(_b);
    if (length < 1e-5) return this;
    _c.subVectors(_b, _a).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(UP, _c);
    return this.add(new THREE.CylinderGeometry(radius, radius, length, sides, 1, true), color, { p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], q });
  }

  /** Single quad, corners counter-clockwise seen from its front. */
  quad(a: V3, b: V3, c: V3, d: V3, color: string): this {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...d], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.computeVertexNormals();
    return this.add(geometry, color);
  }

  tri(a: V3, b: V3, c: V3, color: string): this {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c], 3));
    geometry.setIndex([0, 1, 2]);
    geometry.computeVertexNormals();
    return this.add(geometry, color);
  }

  /* ----------------------------------------------------- flat paint (y up) */

  /** Ring sector lying flat at height `y`. Angles are compass bearings: 0 = north (-Z), clockwise. */
  arc(r0: number, r1: number, from: number, to: number, color: string, y = 0, stepDeg = 6): this {
    const steps = Math.max(1, Math.ceil(((to - from) * 180) / Math.PI / stepDeg));
    for (let i = 0; i < steps; i++) {
      const a0 = from + ((to - from) * i) / steps;
      const a1 = from + ((to - from) * (i + 1)) / steps;
      const s0 = Math.sin(a0);
      const c0 = -Math.cos(a0);
      const s1 = Math.sin(a1);
      const c1 = -Math.cos(a1);
      if (r0 <= 1e-6) this.tri([0, y, 0], [s1 * r1, y, c1 * r1], [s0 * r1, y, c0 * r1], color);
      else this.quad([s0 * r0, y, c0 * r0], [s1 * r0, y, c1 * r0], [s1 * r1, y, c1 * r1], [s0 * r1, y, c0 * r1], color);
    }
    return this;
  }

  /** Flat convex polygon from [x, z] corners in either order; it always faces up. */
  flat(points: readonly (readonly [number, number])[], color: string, y = 0): this {
    let area = 0;
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      area += a[0] * b[1] - b[0] * a[1];
    }
    // With +Z pointing south, a positive shoelace area is the winding that faces down.
    const ring = area > 0 ? [...points].reverse() : points;
    for (let i = 1; i + 1 < ring.length; i++) {
      this.tri([ring[0][0], y, ring[0][1]], [ring[i][0], y, ring[i][1]], [ring[i + 1][0], y, ring[i + 1][1]], color);
    }
    return this;
  }

  /**
   * Flat rectangle centred `along` metres down a line from (ox, oz) in direction (dx, dz) and
   * `across` metres to its right, `length` long and `width` wide.
   */
  stripe(ox: number, oz: number, dx: number, dz: number, along: number, length: number, width: number, color: string, y = 0, across = 0): this {
    // Right-hand side of the direction of travel.
    const rx = -dz;
    const rz = dx;
    const cx = ox + dx * along + rx * across;
    const cz = oz + dz * along + rz * across;
    const hl = length / 2;
    const hw = width / 2;
    return this.flat(
      [
        [cx - dx * hl - rx * hw, cz - dz * hl - rz * hw],
        [cx - dx * hl + rx * hw, cz - dz * hl + rz * hw],
        [cx + dx * hl + rx * hw, cz + dz * hl + rz * hw],
        [cx + dx * hl - rx * hw, cz + dz * hl - rz * hw],
      ],
      color,
      y,
    );
  }

  /* ------------------------------------------------------------- finishing */

  /**
   * Settle dust on everything added so far: each vertex colour is pulled towards `color` by
   * `amount(x, y, z, ny)` (0 … 1), where `ny` is how far its face looks up. Vertices inside
   * one of the `skip` ranges [from, to) are left clean (see `vertices`).
   */
  dust(color: string, amount: (x: number, y: number, z: number, ny: number) => number, skip: readonly (readonly [number, number])[] = []): this {
    _sc.set(color);
    let next = 0;
    for (let v = 0; v < this.pos.length / 3; v++) {
      while (next < skip.length && v >= skip[next][1]) next++;
      if (next < skip.length && v >= skip[next][0]) continue;
      const i = v * 3;
      const k = Math.min(1, Math.max(0, amount(this.pos[i], this.pos[i + 1], this.pos[i + 2], this.nor[i + 1])));
      this.col[i] += (_sc.r - this.col[i]) * k;
      this.col[i + 1] += (_sc.g - this.col[i + 1]) * k;
      this.col[i + 2] += (_sc.b - this.col[i + 2]) * k;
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
