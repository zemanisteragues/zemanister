/**
 * Geometry merger for Hangar Row: many small parts become ONE vertex-coloured geometry, so the
 * whole place draws in a handful of calls. It follows the conventions of the kit's own (private)
 * sculpting helper in props.ts, and adds what a zone needs on top: world-space corner points for
 * colliders and an HDR gain for self-lit parts.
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
const UP = new THREE.Vector3(0, 1, 0);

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

export class Sculpt {
  /** Multiplies the colour of everything added from now on; above 1 is HDR (self-lit parts that bloom). */
  gain = 1;

  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly idx: number[] = [];
  private readonly stack: THREE.Matrix4[] = [new THREE.Matrix4()];

  get empty(): boolean {
    return this.idx.length === 0;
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

  /** The current transform (a copy), e.g. to place a separate mesh where a part would go. */
  matrix(xf?: Xf): THREE.Matrix4 {
    const m = this.stack[this.stack.length - 1].clone();
    return xf ? m.multiply(matrixOf(xf)) : m;
  }

  /** A point of the current local space in the space the geometry is built in. */
  point(x: number, y: number, z: number, target = new THREE.Vector3()): THREE.Vector3 {
    return target.set(x, y, z).applyMatrix4(this.stack[this.stack.length - 1]);
  }

  /** The eight corners of a box as it would be added by `box`, as a flat xyz list: the input of a hull collider. */
  corners(w: number, h: number, d: number, xf?: Xf): number[] {
    const m = this.matrix(xf);
    const out: number[] = [];
    for (const sx of [-0.5, 0.5]) {
      for (const sy of [-0.5, 0.5]) {
        for (const sz of [-0.5, 0.5]) {
          _sv.set(sx * w, sy * h, sz * d).applyMatrix4(m);
          out.push(_sv.x, _sv.y, _sv.z);
        }
      }
    }
    return out;
  }

  /** Local points (flat xyz list) carried into build space, for hull colliders of odd shapes. */
  points(local: readonly number[]): number[] {
    const m = this.stack[this.stack.length - 1];
    const out: number[] = [];
    for (let i = 0; i + 2 < local.length; i += 3) {
      _sv.set(local[i], local[i + 1], local[i + 2]).applyMatrix4(m);
      out.push(_sv.x, _sv.y, _sv.z);
    }
    return out;
  }

  /** `color` null keeps the geometry's own vertex colours. `flip` turns the faces inside out. */
  add(geometry: THREE.BufferGeometry, color: string | null, xf?: Xf, flip = false): this {
    _sm.copy(this.stack[this.stack.length - 1]);
    if (xf) _sm.multiply(matrixOf(xf));
    _sn.getNormalMatrix(_sm);
    const reverse = _sm.determinant() < 0 !== flip;
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const own = color === null ? geometry.getAttribute('color') : undefined;
    if (color !== null) _sc.set(color);
    else _sc.set('#ffffff');
    const k = this.gain;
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
      if (own) this.col.push(own.getX(i) * k, own.getY(i) * k, own.getZ(i) * k);
      else this.col.push(_sc.r * k, _sc.g * k, _sc.b * k);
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

  box(w: number, h: number, d: number, color: string, xf?: Xf): this {
    return this.add(new THREE.BoxGeometry(w, h, d), color, xf);
  }

  /** Upright cylinder / frustum. Facets (not edges) face ±Z, so flat things can sit on them. */
  cyl(rTop: number, rBottom: number, h: number, sides: number, color: string, xf?: Xf, open = false): this {
    return this.add(new THREE.CylinderGeometry(rTop, rBottom, h, sides, 1, open, Math.PI / sides), color, xf);
  }

  /** Sphere, or the band of it between two polar angles (0 = top, π = bottom). */
  ball(r: number, around: number, rows: number, color: string, xf?: Xf, from = 0, span = Math.PI): this {
    return this.add(new THREE.SphereGeometry(r, around, rows, 0, TAU, from, span), color, xf);
  }

  torus(radius: number, tube: number, tubeSides: number, around: number, color: string, xf?: Xf): this {
    return this.add(new THREE.TorusGeometry(radius, tube, tubeSides, around), color, xf);
  }

  /** Extruded outline: [x, y] points (counter-clockwise), `depth` along Z, centred on Z. */
  prism(outline: readonly (readonly [number, number])[], depth: number, color: string, xf?: Xf): this {
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, steps: 1 });
    geometry.translate(0, 0, -depth / 2);
    return this.add(geometry, color, xf);
  }

  /** A plate: a footprint of [x, z] points (either winding) extruded from height `y0` to `y1`. */
  slab(footprint: readonly (readonly [number, number])[], y0: number, y1: number, color: string, xf?: Xf): this {
    // Extrusion runs along the shape's +Z; turned flat, shape (x, -z) lands on footprint (x, z).
    const shape = new THREE.Shape(footprint.map(([x, z]) => new THREE.Vector2(x, -z)));
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false, steps: 1 });
    geometry.rotateX(-HALF_PI);
    geometry.translate(0, y0, 0);
    return this.add(geometry, color, xf);
  }

  /** Flat ring sector lying in the XZ plane at height `y`, facing up. Angle 0 is +X, 90° is -Z. */
  sector(r0: number, r1: number, from: number, to: number, color: string, y = 0, steps?: number): this {
    const count = steps ?? Math.max(1, Math.ceil(((to - from) / TAU) * 40));
    const geometry = new THREE.RingGeometry(r0, r1, count, 1, from, to - from);
    return this.add(geometry, color, { p: [0, y, 0], r: [-HALF_PI, 0, 0] });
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

  /** Single quad, corners counter-clockwise seen from its front. */
  quad(a: V3, b: V3, c: V3, d: V3, color: string): this {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...d], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.computeVertexNormals();
    return this.add(geometry, color);
  }

  /** A round tube through `path` (in the current local space), e.g. a cable lying on the ground. */
  tube(path: readonly V3[], radius: number, sides: number, color: string): this {
    if (path.length < 2) return this;
    const curve = new THREE.CatmullRomCurve3(
      path.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
      false,
      'centripetal',
    );
    const steps = Math.max(4, Math.ceil(curve.getLength() / 1.2));
    return this.add(new THREE.TubeGeometry(curve, steps, radius, sides, false), color);
  }

  /** Multiply every vertex colour added since `from` (see `mark`) by `f(x, y, z)` in build space. */
  fade(f: (x: number, y: number, z: number) => number, from = 0): this {
    for (let i = from * 3; i < this.pos.length; i += 3) {
      const k = f(this.pos[i], this.pos[i + 1], this.pos[i + 2]);
      this.col[i] *= k;
      this.col[i + 1] *= k;
      this.col[i + 2] *= k;
    }
    return this;
  }

  /** Vertex count so far: pass it to `fade` to touch only what is added after this point. */
  mark(): number {
    return this.pos.length / 3;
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

/** The four build targets every builder of the zone writes into; each becomes one mesh. */
export interface Stage {
  /** Lit, flat-shaded, casts and receives shadows. */
  paint: Sculpt;
  /** Self-lit; set `glow.gain` to the intensity before adding (1.3 or more blooms). */
  glow: Sculpt;
  /** Additive light: beams, cones, veils. Vertex colour is the brightness. */
  holo: Sculpt;
  /** Lit markings lying on the ground: receive shadows, cast none. */
  decal: Sculpt;
  /** World-space static colliders, created by the zone once everything is sculpted. */
  solids: Solid[];
}

export type Solid =
  | { kind: 'hull'; points: number[] }
  | { kind: 'cylinder'; x: number; y: number; z: number; halfHeight: number; radius: number };

export function createStage(): Stage {
  return { paint: new Sculpt(), glow: new Sculpt(), holo: new Sculpt(), decal: new Sculpt(), solids: [] };
}

/** Text colour that stays readable on a painted surface of `color`. */
export function inkOn(color: string, dark: string, light: string, threshold = 0.3): string {
  _sc.set(color);
  return 0.2126 * _sc.r + 0.7152 * _sc.g + 0.0722 * _sc.b > threshold ? dark : light;
}

/** Run `build` with every target of the stage inside the same transform. */
export function placed(stage: Stage, xf: Xf, build: () => void): void {
  stage.paint.push(xf);
  stage.glow.push(xf);
  stage.holo.push(xf);
  stage.decal.push(xf);
  build();
  stage.paint.pop();
  stage.glow.pop();
  stage.holo.pop();
  stage.decal.pop();
}

/**
 * A collision drum (upright cylinder) centred on a point of the stage's current local space.
 * Returns its place in `stage.solids`, for whoever needs to find the collider made from it.
 */
export function drum(stage: Stage, at: V3, halfHeight: number, radius: number): number {
  const p = stage.paint.point(at[0], at[1], at[2]);
  return stage.solids.push({ kind: 'cylinder', x: p.x, y: p.y, z: p.z, halfHeight, radius }) - 1;
}
