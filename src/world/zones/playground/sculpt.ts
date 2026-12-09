/**
 * Merges many small parts into one vertex-coloured geometry, like the builder inside the prop
 * kit (which is private to it). The park uses it twice: for its own one-off props, and to bake
 * everything that never moves into a handful of meshes.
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

const _part = new THREE.Matrix4();
const _full = new THREE.Matrix4();
const _normal = new THREE.Matrix3();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

function matrixOf(xf: Xf): THREE.Matrix4 {
  if (xf.p) _p.set(xf.p[0], xf.p[1], xf.p[2]);
  else _p.set(0, 0, 0);
  if (xf.q) _q.copy(xf.q);
  else if (xf.r) _q.setFromEuler(_e.set(xf.r[0], xf.r[1], xf.r[2]));
  else _q.identity();
  if (xf.s === undefined) _s.set(1, 1, 1);
  else if (typeof xf.s === 'number') _s.setScalar(xf.s);
  else _s.set(xf.s[0], xf.s[1], xf.s[2]);
  return _part.compose(_p, _q, _s);
}

export class Sculpt {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly idx: number[] = [];

  get triangles(): number {
    return this.idx.length / 3;
  }

  /**
   * Append a geometry. `color` null keeps its own vertex colours (white if it has none).
   * The geometry is disposed unless `keep` is set (shared kit geometry must be kept).
   */
  add(geometry: THREE.BufferGeometry, color: string | null, xf?: Xf | THREE.Matrix4, keep = false): this {
    if (xf instanceof THREE.Matrix4) _full.copy(xf);
    else if (xf) _full.copy(matrixOf(xf));
    else _full.identity();
    _normal.getNormalMatrix(_full);
    const reverse = _full.determinant() < 0;
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const own = color === null ? geometry.getAttribute('color') : undefined;
    _c.set(color ?? '#ffffff');
    const base = this.pos.length / 3;
    for (let i = 0; i < position.count; i++) {
      _v.fromBufferAttribute(position, i).applyMatrix4(_full);
      this.pos.push(_v.x, _v.y, _v.z);
      if (normal) _v.fromBufferAttribute(normal, i).applyMatrix3(_normal).normalize();
      else _v.set(0, 1, 0);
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
    if (!keep) geometry.dispose();
    return this;
  }

  box(w: number, h: number, d: number, color: string, xf?: Xf): this {
    return this.add(new THREE.BoxGeometry(w, h, d), color, xf);
  }

  /** Upright cylinder / frustum with facets (not edges) facing ±Z. */
  cyl(rTop: number, rBottom: number, h: number, sides: number, color: string, xf?: Xf, open = false): this {
    return this.add(new THREE.CylinderGeometry(rTop, rBottom, h, sides, 1, open, Math.PI / sides), color, xf);
  }

  ball(r: number, around: number, rows: number, color: string, xf?: Xf): this {
    return this.add(new THREE.SphereGeometry(r, around, rows), color, xf);
  }

  /** Part of a torus lying in the XY plane: `arc` radians starting at angle `from` (0 = +X, counter-clockwise). */
  torus(radius: number, tube: number, tubeSides: number, around: number, from: number, arc: number, color: string, xf?: Xf): this {
    const geometry = new THREE.TorusGeometry(radius, tube, tubeSides, around, arc);
    geometry.rotateZ(from);
    return this.add(geometry, color, xf);
  }

  /** A box running from `a` to `b` with cross-section `w` × `d`. */
  beam(a: V3, b: V3, w: number, d: number, color: string): this {
    _a.set(a[0], a[1], a[2]);
    _b.set(b[0], b[1], b[2]);
    const length = _a.distanceTo(_b);
    if (length < 1e-5) return this;
    _v.subVectors(_b, _a).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(UP, _v);
    return this.box(w, length, d, color, { p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], q });
  }

  /** Single quad, corners counter-clockwise seen from its front. */
  quad(a: V3, b: V3, c: V3, d: V3, color: string): this {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...d], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.computeVertexNormals();
    return this.add(geometry, color);
  }

  /** Single triangle; `both` adds the back face as well (as separate vertices, so each side is lit properly). */
  tri(a: V3, b: V3, c: V3, color: string, both = false): this {
    const front = new THREE.BufferGeometry();
    front.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c], 3));
    front.computeVertexNormals();
    this.add(front, color);
    if (both) {
      const back = new THREE.BufferGeometry();
      back.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...c, ...b], 3));
      back.computeVertexNormals();
      this.add(back, color);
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
