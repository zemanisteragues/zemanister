/**
 * The plants' geometry merger: many small parts into ONE vertex-coloured geometry, in the
 * idiom of the kit's `Sculpt`, with the two things a plant needs besides:
 *
 *   flex   how far each corner moves with the wind and under the rover (0 at the root, 1 at a
 *          tip) and where on the wave it rides, read by the plant material's vertex shader;
 *   glow   which corners are self-lit, and how brightly (above 1 they bloom).
 *
 * Model space: metres, the root at the origin, +Y up, a plant that has a front faces -Z.
 */
import * as THREE from 'three';

export type V3 = readonly [number, number, number];
export type Tone = string | THREE.Color;

/** Transform of one part: position, XYZ euler (or quaternion), scale. */
export interface Xf {
  p?: V3;
  r?: V3;
  q?: THREE.Quaternion;
  s?: V3 | number;
}

const _m = new THREE.Matrix4();
const _w = new THREE.Matrix4();
const _n = new THREE.Matrix3();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _t = new THREE.Vector3();
const _side = new THREE.Vector3();
const _up = new THREE.Vector3();
const _color = new THREE.Color();
const _color2 = new THREE.Color();

function matrixOf(xf: Xf): THREE.Matrix4 {
  if (xf.p) _p.set(xf.p[0], xf.p[1], xf.p[2]);
  else _p.set(0, 0, 0);
  if (xf.q) _q.copy(xf.q);
  else if (xf.r) _q.setFromEuler(_e.set(xf.r[0], xf.r[1], xf.r[2]));
  else _q.identity();
  if (xf.s === undefined) _s.set(1, 1, 1);
  else if (typeof xf.s === 'number') _s.setScalar(xf.s);
  else _s.set(xf.s[0], xf.s[1], xf.s[2]);
  return _m.compose(_p, _q, _s);
}

/** A colour as linear RGB, whatever it was given as. */
export function tone(color: Tone): THREE.Color {
  return typeof color === 'string' ? new THREE.Color(color) : color;
}

/** `color` made lighter (k above 1) or darker. */
export function shade(color: Tone, k: number): THREE.Color {
  return tone(color).clone().multiplyScalar(k);
}

/** A colour between two. */
export function blend(a: Tone, b: Tone, t: number): THREE.Color {
  return tone(a).clone().lerp(tone(b), t);
}

/** Flex of one end of a strip or a tube: how far it moves, and its place on the wave. */
export interface Bend {
  /** Weight at the root end and at the tip, 0 … 1. */
  flex: readonly [number, number];
  /** Phase at the root end and at the tip, radians: a difference makes the wave travel along the part. */
  phase?: readonly [number, number];
}

export class Sprig {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly flx: number[] = [];
  private readonly glw: number[] = [];
  private readonly idx: number[] = [];
  private readonly stack: THREE.Matrix4[] = [new THREE.Matrix4()];

  /**
   * Height of the whole plant, metres: a part that gives no flex of its own moves by
   * `sway * (y / height) ^ stiff`, so the crown rides the trunk it stands on.
   */
  height = 1;
  stiff = 2;
  sway = 1;
  /** Self-light of what is added next: 0 lit as painted, 1 and above self-lit at that gain. */
  glow = 0;

  /** Triangles so far. */
  get triangles(): number {
    return this.idx.length / 3;
  }

  /** Everything added until the matching `pop` is placed inside this transform. */
  push(xf: Xf): this {
    this.stack.push(this.stack[this.stack.length - 1].clone().multiply(matrixOf(xf)));
    return this;
  }

  pop(): this {
    if (this.stack.length > 1) this.stack.pop();
    return this;
  }

  private top(): THREE.Matrix4 {
    return this.stack[this.stack.length - 1];
  }

  private flexAt(y: number): number {
    const t = Math.min(1, Math.max(0, y / this.height));
    return this.sway * Math.pow(t, this.stiff);
  }

  /** One corner, already in plant space. `flex` below 0 asks for the default by height. */
  private corner(x: number, y: number, z: number, nx: number, ny: number, nz: number, color: THREE.Color, flex: number, phase: number): number {
    const at = this.pos.length / 3;
    this.pos.push(x, y, z);
    this.nor.push(nx, ny, nz);
    this.col.push(color.r, color.g, color.b);
    this.flx.push(flex < 0 ? this.flexAt(y) : flex, phase);
    this.glw.push(this.glow);
    return at;
  }

  /**
   * Add a geometry, which is consumed. `color` null keeps its own vertex colours; `color2`
   * shades it from `color` at its lowest corner to `color2` at its highest.
   */
  add(geometry: THREE.BufferGeometry, color: Tone | null, xf?: Xf, color2?: Tone): this {
    const world = _w.copy(this.top());
    if (xf) world.multiply(matrixOf(xf));
    _n.getNormalMatrix(world);
    const reverse = world.determinant() < 0;
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const own = color === null ? geometry.getAttribute('color') : undefined;
    const from = color === null ? _color.set('#ffffff') : _color.copy(tone(color));
    const to = color2 ? tone(color2) : null;
    let low = Infinity;
    let high = -Infinity;
    if (to) {
      for (let i = 0; i < position.count; i++) {
        const y = position.getY(i);
        if (y < low) low = y;
        if (y > high) high = y;
      }
    }
    const base = this.pos.length / 3;
    for (let i = 0; i < position.count; i++) {
      _v.fromBufferAttribute(position, i);
      const share = to && high > low ? (_v.y - low) / (high - low) : 0;
      _v.applyMatrix4(world);
      const x = _v.x;
      const y = _v.y;
      const z = _v.z;
      if (normal) _v.fromBufferAttribute(normal, i).applyMatrix3(_n).normalize();
      else _v.set(0, 1, 0);
      if (own) _color2.setRGB(own.getX(i), own.getY(i), own.getZ(i));
      else if (to) _color2.copy(from).lerp(to, share);
      else _color2.copy(from);
      this.corner(x, y, z, _v.x, _v.y, _v.z, _color2, -1, 0);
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
    geometry.dispose();
    return this;
  }

  /** Upright frustum standing on its base: `rBottom` at y = 0, `rTop` at y = h. Open-ended unless `caps`. */
  cyl(rTop: number, rBottom: number, h: number, sides: number, color: Tone, xf?: Xf, caps = false, color2?: Tone): this {
    const geometry = new THREE.CylinderGeometry(rTop, rBottom, h, sides, 1, !caps);
    geometry.translate(0, h / 2, 0);
    return this.add(geometry, color, xf, color2);
  }

  /** Cone standing on its base at y = 0, open underneath. */
  cone(radius: number, h: number, sides: number, color: Tone, xf?: Xf, color2?: Tone): this {
    return this.cyl(0, radius, h, sides, color, xf, false, color2);
  }

  /** A faceted ball round the origin: detail 0 has 20 faces, detail 1 has 80. */
  ball(radius: number, detail: 0 | 1, color: Tone, xf?: Xf, color2?: Tone): this {
    return this.add(new THREE.IcosahedronGeometry(radius, detail), color, xf, color2);
  }

  /** An eight-faced gem round the origin. */
  gem(radius: number, color: Tone, xf?: Xf, color2?: Tone): this {
    return this.add(new THREE.OctahedronGeometry(radius, 0), color, xf, color2);
  }

  /** A four-faced chip round the origin: the cheapest solid there is. */
  chip(radius: number, color: Tone, xf?: Xf): this {
    return this.add(new THREE.TetrahedronGeometry(radius, 0), color, xf);
  }

  /**
   * Surface of revolution about +Y from [radius, y] points running upwards; a radius of 0 is a
   * point (the tip of a cone, the crown of a dome). Colour runs from `color` at its lowest
   * point to `color2` at its highest.
   */
  lathe(profile: readonly (readonly [number, number])[], sides: number, color: Tone, xf?: Xf, color2?: Tone): this {
    const world = _w.copy(this.top());
    if (xf) world.multiply(matrixOf(xf));
    _n.getNormalMatrix(world);
    const from = tone(color);
    const to = color2 ? tone(color2) : null;
    let low = Infinity;
    let high = -Infinity;
    for (const [, y] of profile) {
      if (y < low) low = y;
      if (y > high) high = y;
    }
    let previous = -1;
    let previousPoint = false;
    for (let i = 0; i < profile.length; i++) {
      const [radius, y] = profile[i];
      const point = radius < 0.002;
      _color2.copy(from);
      if (to && high > low) _color2.lerp(to, (y - low) / (high - low));
      const first = this.pos.length / 3;
      const count = point ? 1 : sides;
      for (let k = 0; k < count; k++) {
        const angle = (k / sides) * Math.PI * 2;
        const cos = point ? 0 : Math.cos(angle);
        const sin = point ? 0 : Math.sin(angle);
        _a.set(cos * radius, y, sin * radius).applyMatrix4(world);
        _b.set(cos, point ? 1 : 0.3, sin).applyMatrix3(_n).normalize();
        this.corner(_a.x, _a.y, _a.z, _b.x, _b.y, _b.z, _color2, -1, 0);
      }
      if (previous >= 0 && !(point && previousPoint)) {
        for (let k = 0; k < sides; k++) {
          const next = (k + 1) % sides;
          if (previousPoint) this.idx.push(previous, first + next, first + k);
          else if (point) this.idx.push(previous + k, previous + next, first);
          else this.idx.push(previous + k, previous + next, first + next, previous + k, first + next, first + k);
        }
      }
      previous = first;
      previousPoint = point;
    }
    return this;
  }

  /**
   * One triangle, seen from both sides (the plant material is two-sided). `a` and `b` are its
   * root end, `c` its tip: `tip` and the second values of `bend` belong to `c`.
   */
  tri(a: V3, b: V3, c: V3, color: Tone, bend?: Bend, tip?: Tone): this {
    const m = this.top();
    _a.set(a[0], a[1], a[2]).applyMatrix4(m);
    _b.set(b[0], b[1], b[2]).applyMatrix4(m);
    _c.set(c[0], c[1], c[2]).applyMatrix4(m);
    _t.subVectors(_b, _a);
    _side.subVectors(_c, _a);
    _up.crossVectors(_t, _side).normalize();
    const root = tone(color);
    const end = tip ? tone(tip) : root;
    const f0 = bend ? bend.flex[0] : -1;
    const f1 = bend ? bend.flex[1] : -1;
    const p0 = bend?.phase ? bend.phase[0] : 0;
    const p1 = bend?.phase ? bend.phase[1] : 0;
    const ia = this.corner(_a.x, _a.y, _a.z, _up.x, _up.y, _up.z, root, f0, p0);
    const ib = this.corner(_b.x, _b.y, _b.z, _up.x, _up.y, _up.z, root, f0, p0);
    const ic = this.corner(_c.x, _c.y, _c.z, _up.x, _up.y, _up.z, end, f1, p1);
    this.idx.push(ia, ib, ic);
    return this;
  }

  /**
   * A flat leaf from `from` to `to`: a point at each end and `width` across at its `waist`
   * (a share of its length, default 0.4). Two triangles. Its flat side faces `face`.
   */
  kite(from: V3, to: V3, width: number, face: V3, color: Tone, tip?: Tone, bend?: Bend, waist = 0.4): this {
    _t.set(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    _up.set(face[0], face[1], face[2]);
    _side.crossVectors(_t, _up);
    if (_side.lengthSq() < 1e-8) _side.set(1, 0, 0);
    _side.normalize().multiplyScalar(width / 2);
    const mx = from[0] + _t.x * waist;
    const my = from[1] + _t.y * waist;
    const mz = from[2] + _t.z * waist;
    const left: V3 = [mx - _side.x, my - _side.y, mz - _side.z];
    const right: V3 = [mx + _side.x, my + _side.y, mz + _side.z];
    const root = tone(color);
    const end = tip ? tone(tip) : root;
    const middle = root.clone().lerp(end, waist);
    const f0 = bend ? bend.flex[0] : -1;
    const f1 = bend ? bend.flex[1] : -1;
    const fm = bend ? f0 + (f1 - f0) * waist : -1;
    const p0 = bend?.phase ? bend.phase[0] : 0;
    const p1 = bend?.phase ? bend.phase[1] : 0;
    const pm = p0 + (p1 - p0) * waist;
    this.tri(right, left, from, middle, { flex: [fm, f0], phase: [pm, p0] }, root);
    this.tri(left, right, to, middle, { flex: [fm, f1], phase: [pm, p1] }, end);
    return this;
  }

  /**
   * A flat ribbon along `points`, `widths` wide at each (a number: the same all along; a width
   * of 0 ends it in a point). Its flat side faces `face` as nearly as the path allows. Colour
   * runs from `color` at the first point to `tip` at the last.
   */
  strip(points: readonly V3[], widths: number | readonly number[], face: V3, color: Tone, tip?: Tone, bend?: Bend): this {
    const m = this.top();
    const count = points.length;
    if (count < 2) return this;
    const root = tone(color);
    const end = tip ? tone(tip) : root;
    let previous = -1;
    for (let i = 0; i < count; i++) {
      const here = points[i];
      const before = points[Math.max(0, i - 1)];
      const after = points[Math.min(count - 1, i + 1)];
      _t.set(after[0] - before[0], after[1] - before[1], after[2] - before[2]).normalize();
      _up.set(face[0], face[1], face[2]);
      _side.crossVectors(_t, _up);
      if (_side.lengthSq() < 1e-8) _side.set(1, 0, 0);
      _side.normalize();
      _up.crossVectors(_side, _t).normalize().transformDirection(m);
      const half = (typeof widths === 'number' ? widths : widths[i]) / 2;
      const share = i / (count - 1);
      _color2.copy(root).lerp(end, share);
      const flex = bend ? bend.flex[0] + (bend.flex[1] - bend.flex[0]) * share : -1;
      const phase = bend?.phase ? bend.phase[0] + (bend.phase[1] - bend.phase[0]) * share : 0;
      _a.set(here[0] - _side.x * half, here[1] - _side.y * half, here[2] - _side.z * half).applyMatrix4(m);
      _b.set(here[0] + _side.x * half, here[1] + _side.y * half, here[2] + _side.z * half).applyMatrix4(m);
      const left = this.corner(_a.x, _a.y, _a.z, _up.x, _up.y, _up.z, _color2, flex, phase);
      const right = this.corner(_b.x, _b.y, _b.z, _up.x, _up.y, _up.z, _color2, flex, phase);
      if (previous >= 0) this.idx.push(previous, previous + 1, right, previous, right, left);
      previous = left;
    }
    return this;
  }

  /**
   * A tube along `points` with `radii` at each (0 at the last point closes it to a tip),
   * `sides` round. Colour runs from `color` to `tip` along it.
   */
  tube(points: readonly V3[], radii: number | readonly number[], sides: number, color: Tone, tip?: Tone, bend?: Bend): this {
    const m = this.top();
    const count = points.length;
    if (count < 2) return this;
    const root = tone(color);
    const end = tip ? tone(tip) : root;
    let previous = -1;
    for (let i = 0; i < count; i++) {
      const here = points[i];
      const before = points[Math.max(0, i - 1)];
      const after = points[Math.min(count - 1, i + 1)];
      _t.set(after[0] - before[0], after[1] - before[1], after[2] - before[2]).normalize();
      // Any vector not along the path gives a frame; the rings need not line up exactly.
      _up.set(0, 0, 1);
      if (Math.abs(_t.z) > 0.9) _up.set(1, 0, 0);
      _side.crossVectors(_t, _up).normalize();
      _up.crossVectors(_side, _t).normalize();
      const radius = typeof radii === 'number' ? radii : radii[i];
      const share = i / (count - 1);
      _color2.copy(root).lerp(end, share);
      const flex = bend ? bend.flex[0] + (bend.flex[1] - bend.flex[0]) * share : -1;
      const phase = bend?.phase ? bend.phase[0] + (bend.phase[1] - bend.phase[0]) * share : 0;
      const ring = this.pos.length / 3;
      for (let k = 0; k < sides; k++) {
        const angle = (k / sides) * Math.PI * 2;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        _b.set(_side.x * cos + _up.x * sin, _side.y * cos + _up.y * sin, _side.z * cos + _up.z * sin);
        _a.set(here[0] + _b.x * radius, here[1] + _b.y * radius, here[2] + _b.z * radius).applyMatrix4(m);
        _b.transformDirection(m);
        this.corner(_a.x, _a.y, _a.z, _b.x, _b.y, _b.z, _color2, flex, phase);
      }
      if (previous >= 0) {
        for (let k = 0; k < sides; k++) {
          const next = (k + 1) % sides;
          this.idx.push(previous + k, previous + next, ring + next, previous + k, ring + next, ring + k);
        }
      }
      previous = ring;
    }
    return this;
  }

  /** A flat many-sided plate round the origin in the XZ plane, facing up. */
  plate(radius: number, sides: number, color: Tone, xf?: Xf): this {
    const geometry = new THREE.CircleGeometry(radius, sides);
    geometry.rotateX(-Math.PI / 2);
    return this.add(geometry, color, xf);
  }

  /**
   * A long gem from `from` to `to`: a point at each end and a square waist `width` across,
   * `waist` of the way along (default 0.3). Eight faces.
   */
  shard(from: V3, to: V3, width: number, color: Tone, tip?: Tone, bend?: Bend, waist = 0.3): this {
    _a.set(from[0], from[1], from[2]);
    _b.set(to[0], to[1], to[2]);
    _t.subVectors(_b, _a);
    const length = _t.length();
    if (length < 1e-5) return this;
    _t.divideScalar(length);
    _up.set(0, 1, 0);
    if (Math.abs(_t.y) > 0.9) _up.set(1, 0, 0);
    _side.crossVectors(_t, _up).normalize();
    _up.crossVectors(_side, _t).normalize();
    const half = width / 2;
    const mid: V3 = [from[0] + _t.x * length * waist, from[1] + _t.y * length * waist, from[2] + _t.z * length * waist];
    const ring: V3[] = [
      [mid[0] + _side.x * half, mid[1] + _side.y * half, mid[2] + _side.z * half],
      [mid[0] + _up.x * half, mid[1] + _up.y * half, mid[2] + _up.z * half],
      [mid[0] - _side.x * half, mid[1] - _side.y * half, mid[2] - _side.z * half],
      [mid[0] - _up.x * half, mid[1] - _up.y * half, mid[2] - _up.z * half],
    ];
    const root = tone(color);
    const end = tip ? tone(tip) : root;
    const middle = root.clone().lerp(end, waist);
    const f0 = bend ? bend.flex[0] : -1;
    const f1 = bend ? bend.flex[1] : -1;
    const fm = bend ? f0 + (f1 - f0) * waist : -1;
    const p0 = bend?.phase ? bend.phase[0] : 0;
    const p1 = bend?.phase ? bend.phase[1] : 0;
    const pm = p0 + (p1 - p0) * waist;
    for (let k = 0; k < 4; k++) {
      const a = ring[k];
      const b = ring[(k + 1) % 4];
      this.tri(b, a, from, middle, { flex: [fm, f0], phase: [pm, p0] }, root);
      this.tri(a, b, to, middle, { flex: [fm, f1], phase: [pm, p1] }, end);
    }
    return this;
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geometry.setAttribute('aFlex', new THREE.Float32BufferAttribute(this.flx, 2));
    geometry.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.glw, 1));
    geometry.setIndex(this.idx);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  }
}
