/**
 * Geometry tools for the Crystal Field: a builder that merges many small parts into one
 * vertex-coloured mesh (one draw call for a whole layer of the zone) and the crystal shapes.
 *
 * Everything is built in the frame set with `setFrame`, so a formation is described in its own
 * local space (front towards -Z, like every kit prop) and lands in the zone's shared meshes.
 */
import * as THREE from 'three';

const _m = new THREE.Matrix4();
const _n = new THREE.Matrix3();
const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

export type V3 = readonly [number, number, number];

/** Position, XYZ euler and uniform or per-axis scale of one part. */
export interface Xf {
  p?: V3;
  r?: V3;
  q?: THREE.Quaternion;
  s?: number | V3;
}

function compose(xf: Xf | undefined, target: THREE.Matrix4): THREE.Matrix4 {
  if (!xf) return target.identity();
  if (xf.p) _v.set(xf.p[0], xf.p[1], xf.p[2]);
  else _v.set(0, 0, 0);
  if (xf.q) _q.copy(xf.q);
  else if (xf.r) _q.setFromEuler(_e.set(xf.r[0], xf.r[1], xf.r[2]));
  else _q.identity();
  if (xf.s === undefined) _s.set(1, 1, 1);
  else if (typeof xf.s === 'number') _s.setScalar(xf.s);
  else _s.set(xf.s[0], xf.s[1], xf.s[2]);
  return target.compose(_v, _q, _s);
}

/** Small deterministic generator (mulberry32), so the field grows the same way on every visit. */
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

export class MeshBuilder {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly uvs: number[] = [];
  private readonly idx: number[] = [];
  private readonly frame = new THREE.Matrix4();

  /** `withUv` keeps texture coordinates (text layers); colour is always kept. */
  constructor(private readonly withUv = false) {}

  get empty(): boolean {
    return this.idx.length === 0;
  }

  /** Index entries written so far: where the next part's triangles will start in the built geometry. */
  get indexCount(): number {
    return this.idx.length;
  }

  /** Everything added from now on is placed inside this transform. */
  setFrame(matrix: THREE.Matrix4 | null): this {
    if (matrix) this.frame.copy(matrix);
    else this.frame.identity();
    return this;
  }

  /**
   * Append a geometry. `color` null keeps its own vertex colours; `gain` multiplies the colour
   * (above 1 is HDR, for unlit glow layers). The geometry is disposed unless `keep` is set
   * (shared kit geometry must be kept).
   */
  add(geometry: THREE.BufferGeometry, color: string | null, xf?: Xf, gain = 1, keep = false): this {
    _m.copy(this.frame).multiply(compose(xf, new THREE.Matrix4()));
    _n.getNormalMatrix(_m);
    const reverse = _m.determinant() < 0;
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const uv = geometry.getAttribute('uv');
    const own = color === null ? geometry.getAttribute('color') : undefined;
    if (color !== null) _c.set(color).multiplyScalar(gain);
    else _c.setScalar(gain);
    const base = this.pos.length / 3;
    for (let i = 0; i < position.count; i++) {
      _v.fromBufferAttribute(position, i).applyMatrix4(_m);
      this.pos.push(_v.x, _v.y, _v.z);
      if (normal) _v.fromBufferAttribute(normal, i).applyMatrix3(_n).normalize();
      else _v.set(0, 1, 0);
      this.nor.push(_v.x, _v.y, _v.z);
      if (own) this.col.push(own.getX(i) * gain, own.getY(i) * gain, own.getZ(i) * gain);
      else this.col.push(_c.r, _c.g, _c.b);
      if (this.withUv) this.uvs.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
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

  box(w: number, h: number, d: number, color: string, xf?: Xf, gain = 1): this {
    return this.add(new THREE.BoxGeometry(w, h, d), color, xf, gain);
  }

  /** Upright cylinder / frustum with a facet (not an edge) facing ±Z. */
  cyl(rTop: number, rBottom: number, h: number, sides: number, color: string, xf?: Xf, gain = 1): this {
    return this.add(new THREE.CylinderGeometry(rTop, rBottom, h, sides, 1, false, Math.PI / sides), color, xf, gain);
  }

  /** A square bar from `a` to `b`. */
  beam(a: V3, b: V3, thickness: number, color: string, gain = 1): this {
    _a.set(a[0], a[1], a[2]);
    _b.set(b[0], b[1], b[2]);
    const length = _a.distanceTo(_b);
    if (length < 1e-5) return this;
    const q = new THREE.Quaternion().setFromUnitVectors(UP, _b.sub(_a).normalize());
    return this.box(thickness, length, thickness, color, { p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], q }, gain);
  }

  /**
   * Raw polygon as a triangle fan: `points` counter-clockwise seen from its front. `shade`
   * (one value per corner) scales the colour, for gradients on additive layers; `uv` gives
   * every corner the same texture coordinate (a flat-coloured texel) unless `uvs` is given.
   */
  fan(points: readonly V3[], color: string, opts: { gain?: number; shade?: readonly number[]; uv?: readonly [number, number]; uvs?: readonly (readonly [number, number])[]; twoSided?: boolean } = {}): this {
    const gain = opts.gain ?? 1;
    _c.set(color).multiplyScalar(gain);
    _n.getNormalMatrix(this.frame);
    _a.set(points[1][0] - points[0][0], points[1][1] - points[0][1], points[1][2] - points[0][2]);
    _b.set(points[2][0] - points[0][0], points[2][1] - points[0][1], points[2][2] - points[0][2]);
    const normal = _a.cross(_b).normalize().applyMatrix3(_n).normalize();
    const nx = normal.x;
    const ny = normal.y;
    const nz = normal.z;
    const flip = this.frame.determinant() < 0;
    for (const side of opts.twoSided ? [1, -1] : [1]) {
      const base = this.pos.length / 3;
      points.forEach((point, i) => {
        _v.set(point[0], point[1], point[2]).applyMatrix4(this.frame);
        this.pos.push(_v.x, _v.y, _v.z);
        this.nor.push(nx * side, ny * side, nz * side);
        const k = opts.shade ? opts.shade[i] : 1;
        this.col.push(_c.r * k, _c.g * k, _c.b * k);
        if (this.withUv) {
          const uv = opts.uvs ? opts.uvs[i] : (opts.uv ?? [0, 0]);
          this.uvs.push(uv[0], uv[1]);
        }
      });
      for (let i = 1; i + 1 < points.length; i++) {
        if (side === 1 !== flip) this.idx.push(base, base + i, base + i + 1);
        else this.idx.push(base, base + i + 1, base + i);
      }
    }
    return this;
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.withUv) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setIndex(this.idx);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  }
}

/**
 * Switch a stretch of a merged mesh's triangles off and on again without a draw call of its
 * own: off, each triangle is collapsed onto its first corner; on, the index is written back.
 * `start` and `count` are index entries (see `MeshBuilder.indexCount`).
 */
export function rangeSwitch(mesh: THREE.Mesh, start: number, count: number): (on: boolean) => void {
  const index = mesh.geometry.getIndex();
  if (!index || count <= 0) return () => undefined;
  let saved: Uint32Array | null = null;
  let shown = true;
  return (on) => {
    if (on === shown) return;
    shown = on;
    if (!saved) {
      saved = new Uint32Array(count);
      for (let i = 0; i < count; i++) saved[i] = index.getX(start + i);
    }
    for (let i = 0; i < count; i++) index.setX(start + i, saved[on ? i : i - (i % 3)]);
    index.addUpdateRange(start, count);
    index.needsUpdate = true;
  };
}

export interface CrystalShape {
  /** Widest radius, metres. */
  radius: number;
  height: number;
  /** How far the point sits off the axis, as a fraction of the radius (a chisel tip). Default none. */
  tip?: readonly [number, number];
  /** Metres the foot is sunk below its origin so a leaning crystal never shows a gap. Default 0.1. */
  sink?: number;
}

/**
 * A six-sided crystal standing on its origin: a slightly swollen prism with a long faceted
 * point, in the family of the kit's crystals. Flat-shaded materials give it its facets.
 */
export function crystalGeometry(shape: CrystalShape): THREE.BufferGeometry {
  const { radius: r, height: h } = shape;
  const sink = shape.sink ?? 0.1;
  const profile = [
    new THREE.Vector2(r * 0.74, -sink),
    new THREE.Vector2(r, h * 0.5),
    new THREE.Vector2(r * 0.7, h * 0.8),
    new THREE.Vector2(0.0005, h),
  ];
  const geometry = new THREE.LatheGeometry(profile, 6);
  if (shape.tip) {
    const position = geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i);
      if (y > h * 0.99) position.setXYZ(i, shape.tip[0] * r, y, shape.tip[1] * r);
      // The shoulder leans a little towards the tip so the facets stay planar-looking.
      else if (y > h * 0.7) position.setXYZ(i, position.getX(i) + shape.tip[0] * r * 0.3, y, position.getZ(i) + shape.tip[1] * r * 0.3);
    }
    geometry.computeVertexNormals();
  }
  return geometry;
}

/** The glowing heart of a crystal of the given shape: the same form, well inside the shell. */
export function crystalCoreGeometry(shape: CrystalShape): THREE.BufferGeometry {
  const { radius: r, height: h } = shape;
  const profile = [
    new THREE.Vector2(r * 0.3, 0),
    new THREE.Vector2(r * 0.46, h * 0.46),
    new THREE.Vector2(r * 0.28, h * 0.7),
    new THREE.Vector2(0.0005, h * 0.86),
  ];
  const geometry = new THREE.LatheGeometry(profile, 6);
  if (shape.tip) {
    const position = geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i);
      if (y > h * 0.6) position.setXYZ(i, position.getX(i) + shape.tip[0] * r * 0.4, y, position.getZ(i) + shape.tip[1] * r * 0.4);
    }
  }
  return geometry;
}
