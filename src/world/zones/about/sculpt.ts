/**
 * Geometry plumbing for the Observatory: a small vertex-coloured sculpting helper and a batch
 * that turns a whole place into a handful of draw calls.
 *
 * The prop kit builds one mesh (or three) per prop, which is right for a prop but adds up fast
 * for a place: twenty static props are sixty draw calls before shadows. Everything that never
 * moves is therefore merged here by role: one lit mesh that casts shadows, one that only
 * receives them, one self-lit mesh and one additive mesh. Kit props are baked in after they have
 * given up their colliders, so they still look and collide exactly like the kit's. A prop that
 * the rover can knock down is baked like the rest; `place` hands back what is needed to cut it
 * out of the merged meshes again for as long as it lies broken (see dressing.ts, the lamps).
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { mat } from '../../materials';
import { addStaticColliders, disposeProp, setOnGround } from '../../props';
import type { Placement, PropLike } from '../../props';
import type { BreakableHandle, GameContext } from '../../../types';

export type V3 = readonly [number, number, number];

/** Transform of one part: position, XYZ euler (or quaternion), scale. */
export interface Xf {
  p?: V3;
  r?: V3;
  q?: THREE.Quaternion;
  s?: V3 | number;
}

const TAU = Math.PI * 2;
const HALF_PI = Math.PI / 2;
const UP = new THREE.Vector3(0, 1, 0);

const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _n = new THREE.Matrix3();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Color();
const _tint = new THREE.Color();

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

/** Linear RGB of a hex colour times `gain` (above 1 is HDR: it blooms on a self-lit mesh). */
export type Tint = readonly [number, number, number];

export function tint(color: string, gain = 1): Tint {
  _tint.set(color).multiplyScalar(gain);
  return [_tint.r, _tint.g, _tint.b];
}

/** Merges many parts into one vertex-coloured geometry. Parts handed to `add` are consumed. */
export class Sculpt {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly idx: number[] = [];
  private readonly stack: THREE.Matrix4[] = [new THREE.Matrix4()];

  get empty(): boolean {
    return this.idx.length === 0;
  }

  /** Index entries written so far: where the next part's triangles will start in the built geometry. */
  get indexCount(): number {
    return this.idx.length;
  }

  /** Everything added until the matching `pop` is placed inside this transform. */
  push(xf: Xf): this {
    this.stack.push(this.stack[this.stack.length - 1].clone().multiply(matrixOf(xf, _m)));
    return this;
  }

  pop(): this {
    if (this.stack.length > 1) this.stack.pop();
    return this;
  }

  private append(
    geometry: THREE.BufferGeometry,
    matrix: THREE.Matrix4,
    color: Tint | null,
    flip: boolean,
    scaleOwn?: Tint,
  ): void {
    _n.getNormalMatrix(matrix);
    const reverse = matrix.determinant() < 0 !== flip;
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const own = color === null ? geometry.getAttribute('color') : undefined;
    const base = this.pos.length / 3;
    for (let i = 0; i < position.count; i++) {
      _v.fromBufferAttribute(position, i).applyMatrix4(matrix);
      this.pos.push(_v.x, _v.y, _v.z);
      if (normal) {
        _v.fromBufferAttribute(normal, i).applyMatrix3(_n).normalize();
        if (flip) _v.negate();
      } else {
        _v.set(0, 1, 0);
      }
      this.nor.push(_v.x, _v.y, _v.z);
      if (color) this.col.push(color[0], color[1], color[2]);
      else if (own && scaleOwn) this.col.push(own.getX(i) * scaleOwn[0], own.getY(i) * scaleOwn[1], own.getZ(i) * scaleOwn[2]);
      else if (own) this.col.push(own.getX(i), own.getY(i), own.getZ(i));
      else if (scaleOwn) this.col.push(scaleOwn[0], scaleOwn[1], scaleOwn[2]);
      else this.col.push(1, 1, 1);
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
  }

  /** `color` null keeps the geometry's own vertex colours. `flip` turns the faces inside out. */
  add(geometry: THREE.BufferGeometry, color: string | Tint | null, xf?: Xf, flip = false): this {
    _m.copy(this.stack[this.stack.length - 1]);
    if (xf) _m.multiply(matrixOf(xf, _m2));
    this.append(geometry, _m, typeof color === 'string' ? tint(color) : color, flip);
    geometry.dispose();
    return this;
  }

  /**
   * Copy a mesh that already stands in the world (its geometry is left alone: kit geometry is
   * shared). `color` replaces the vertex colours; `scale` multiplies them (or white if the
   * geometry has none).
   */
  bake(mesh: THREE.Mesh, color: Tint | null, scale?: Tint): this {
    mesh.updateWorldMatrix(true, false);
    this.append(mesh.geometry, mesh.matrixWorld, color, false, scale);
    return this;
  }

  box(w: number, h: number, d: number, color: string | Tint, xf?: Xf): this {
    return this.add(new THREE.BoxGeometry(w, h, d), color, xf);
  }

  /** Upright cylinder / frustum. Facets (not edges) face ±Z, like the kit's. */
  cyl(rTop: number, rBottom: number, h: number, sides: number, color: string | Tint, xf?: Xf, open = false): this {
    return this.add(new THREE.CylinderGeometry(rTop, rBottom, h, sides, 1, open, Math.PI / sides), color, xf);
  }

  /** Sphere, or the band of it between two polar angles (0 = top, π = bottom). */
  ball(r: number, around: number, rows: number, color: string | Tint, xf?: Xf, from = 0, span = Math.PI): this {
    return this.add(new THREE.SphereGeometry(r, around, rows, 0, TAU, from, span), color, xf);
  }

  torus(radius: number, tube: number, tubeSides: number, around: number, color: string | Tint, xf?: Xf): this {
    return this.add(new THREE.TorusGeometry(radius, tube, tubeSides, around), color, xf);
  }

  /** Flat ring sector in the XZ plane at height `y`, facing up. Angle 0 is +X, 90° is -Z. */
  sector(r0: number, r1: number, from: number, to: number, steps: number, color: string | Tint, y = 0): this {
    return this.add(new THREE.RingGeometry(r0, r1, steps, 1, from, to - from), color, { p: [0, y, 0], r: [-HALF_PI, 0, 0] });
  }

  /** A box running from `a` to `b` with cross-section `w` × `d`. */
  beam(a: V3, b: V3, w: number, d: number, color: string | Tint): this {
    _a.set(a[0], a[1], a[2]);
    _b.set(b[0], b[1], b[2]);
    const length = _a.distanceTo(_b);
    if (length < 1e-5) return this;
    const q = new THREE.Quaternion().setFromUnitVectors(UP, _b.sub(_a).normalize());
    return this.box(w, length, d, color, { p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], q });
  }

  /**
   * Single quad. The winding is chosen so that it faces `towards` (a point on its lit side),
   * which saves working out corner order for every panel of a curved shell.
   */
  quad(a: V3, b: V3, c: V3, d: V3, color: string | Tint, towards: V3): this {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...d], 3));
    _a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    _b.set(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    // A quad that has collapsed to a triangle at `b` still needs a usable normal.
    if (_a.lengthSq() < 1e-10) _a.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    _a.cross(_b);
    _b.set(towards[0] - a[0], towards[1] - a[1], towards[2] - a[2]);
    geometry.setIndex(_a.dot(_b) >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]);
    geometry.computeVertexNormals();
    return this.add(geometry, color);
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

/** The four materials a place needs. Created per zone and released with it. */
export interface PlaceMaterials {
  /** Lit, flat-shaded, vertex-coloured: the same recipe as the kit's painted parts. */
  paint: THREE.MeshStandardMaterial;
  /** The same, nudged towards the camera for decals lying on the ground. */
  decal: THREE.MeshStandardMaterial;
  /** Self-lit, vertex-coloured; colours above 1 bloom. */
  glow: THREE.MeshBasicMaterial;
  /** Additive, vertex-coloured: light pools and beams. */
  additive: THREE.MeshBasicMaterial;
  dispose(): void;
}

export function createPlaceMaterials(): PlaceMaterials {
  const paint = mat('#ffffff').clone();
  paint.vertexColors = true;
  const decal = paint.clone();
  decal.polygonOffset = true;
  decal.polygonOffsetFactor = -2;
  decal.polygonOffsetUnits = -2;
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const additive = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    // Additive light has no back-to-front order to respect; one pass instead of three's two.
    forceSinglePass: true,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  return {
    paint,
    decal,
    glow,
    additive,
    dispose() {
      paint.dispose();
      decal.dispose();
      glow.dispose();
      additive.dispose();
    },
  };
}

/**
 * three draws a transparent double-sided mesh twice (back faces, then front faces). For the
 * additive light columns, ripples and beams of the kit's beacon pads and holo screens the
 * order makes no difference, so their materials are switched to a single pass: two draw calls
 * saved per pad. Only for those two props: their additive materials are per-instance clones,
 * whereas a lamp's light pool, for one, uses a material the whole kit shares.
 */
export function singlePassLights(object: THREE.Object3D): void {
  object.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const material = node.material as THREE.Material;
    if (material.transparent && material.side === THREE.DoubleSide && material.blending === THREE.AdditiveBlending) {
      material.forceSinglePass = true;
    }
  });
}

/**
 * The dark plate of a kit beacon pad (or of a row of them) never moves, so it goes into the
 * merged meshes: a draw call less per pad. Into the solid mesh, not the decals: the lit rings
 * lie 6 mm over the plate, and a decal's depth offset would draw the plate over them.
 */
export function bakePlate(batch: StaticBatch, pad: THREE.Object3D): void {
  const plates: THREE.Mesh[] = [];
  pad.traverse((node) => {
    if (node instanceof THREE.Mesh && node.material instanceof THREE.MeshStandardMaterial) plates.push(node);
  });
  for (const plate of plates) {
    batch.solid.bake(plate, null);
    plate.removeFromParent();
  }
}

/** Which of the batch's merged meshes a part went into. */
export type BatchRole = 'solid' | 'flat' | 'glow' | 'additive';

/** What `StaticBatch.place` leaves behind of a prop, for whoever wants to take the prop apart again. */
export interface Placed {
  /** The static colliders made for it. */
  colliders: RAPIER.Collider[];
  /** What could not be merged and stays an object of its own: a halo sprite, a label. */
  loose: THREE.Object3D[];
  /** The stretch of the additive mesh's index it wrote (its pool of light): first entry and how many. */
  additive: { start: number; count: number };
}

/**
 * Switch a stretch of a merged mesh's triangles off and on again without a draw call of its
 * own: off, each triangle is collapsed onto its first corner; on, the index is written back.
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

/** Everything of a place that never moves, in world coordinates. */
export class StaticBatch {
  /** Lit parts big enough to cast a shadow. */
  readonly solid = new Sculpt();
  /** Lit parts that only receive shadows: ground decals, thin trim, cables. */
  readonly flat = new Sculpt();
  /** Self-lit parts; use `tint(color, gain)` for the colour. */
  readonly glow = new Sculpt();
  /** Additive parts (light pools). */
  readonly additive = new Sculpt();

  private readonly colliders: RAPIER.Collider[] = [];
  private readonly kept: THREE.Object3D[] = [];
  private readonly owners: THREE.Object3D[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly meshes = new Map<BatchRole, THREE.Mesh>();
  private readonly jobs: (() => void)[] = [];
  /** Breakable parts of the batch, with where each stands; removed (and so put back) before the colliders go. */
  readonly fragile: { name: string; x: number; z: number; handle: BreakableHandle }[] = [];

  constructor(
    private readonly ctx: GameContext,
    readonly group: THREE.Group,
  ) {}

  /** Box collider given by its centre, half extents and heading. */
  box(x: number, y: number, z: number, hx: number, hy: number, hz: number, heading = 0): void {
    this.colliders.push(this.ctx.physics.addStaticBox({ x, y, z }, { x: hx, y: hy, z: hz }, heading));
  }

  /** Upright cylinder collider standing on height `y`. */
  cylinder(x: number, y: number, z: number, radius: number, height: number): void {
    this.colliders.push(
      this.ctx.physics.addStatic(this.ctx.rapier.ColliderDesc.cylinder(height / 2, radius), {
        position: { x, y: y + height / 2, z },
        friction: 0.8,
      }),
    );
  }

  /** Convex collider around world-space points (x, y, z triples). */
  hull(points: number[], friction = 0.8): void {
    const desc = this.ctx.rapier.ColliderDesc.convexHull(new Float32Array(points));
    if (desc) this.colliders.push(this.ctx.physics.addStatic(desc, { friction }));
  }

  /**
   * Stand a kit prop on the ground, take its colliders and merge what it is made of into the
   * batch. Sprites and textured meshes cannot be merged; they are adopted as they are.
   * `shadow: false` files the prop under the parts that do not cast one.
   */
  place(prop: PropLike, at: Placement, opts: { collide?: boolean; shadow?: boolean } = {}): Placed {
    const object = prop instanceof THREE.Object3D ? prop : prop.object;
    setOnGround(this.ctx, object, at);
    object.updateWorldMatrix(true, true);
    const colliders = (opts.collide ?? true) ? addStaticColliders(this.ctx, object) : [];
    this.colliders.push(...colliders);
    const start = this.additive.indexCount;
    const loose = this.bake(object, opts.shadow ?? true);
    return { colliders, loose, additive: { start, count: this.additive.indexCount - start } };
  }

  /** Merge an object that already stands where it belongs (no colliders are made). Returns what it could not merge. */
  bake(object: THREE.Object3D, shadow = true): THREE.Object3D[] {
    object.updateWorldMatrix(true, true);
    const loose: THREE.Object3D[] = [];
    object.traverse((node) => {
      if (node instanceof THREE.Sprite) {
        loose.push(node);
        return;
      }
      if (!(node instanceof THREE.Mesh)) return;
      const material = node.material as THREE.Material;
      if (material instanceof THREE.MeshStandardMaterial && !material.map && !material.transparent) {
        const target = shadow && node.castShadow ? this.solid : this.flat;
        target.bake(node, material.vertexColors ? null : [material.color.r, material.color.g, material.color.b]);
      } else if (material instanceof THREE.MeshBasicMaterial && !material.map && !material.transparent) {
        // The kit's self-lit parts carry their colour (already HDR) on the material.
        this.glow.bake(node, [material.color.r, material.color.g, material.color.b]);
      } else if (material instanceof THREE.MeshBasicMaterial && !material.map && material.blending === THREE.AdditiveBlending) {
        _c.copy(material.color).multiplyScalar(material.opacity);
        this.additive.bake(node, material.vertexColors ? null : [_c.r, _c.g, _c.b], [_c.r, _c.g, _c.b]);
      } else {
        loose.push(node);
      }
    });
    for (const node of loose) {
      this.group.attach(node);
      this.kept.push(node);
    }
    // With nothing adopted the prop's own resources (a cable's geometry, say) can go right away.
    if (loose.length === 0) disposeProp(object);
    else this.owners.push(object);
    return loose;
  }

  /** One of the merged meshes, once `finish` has made them (null if nothing went into it). */
  mesh(role: BatchRole): THREE.Mesh | null {
    return this.meshes.get(role) ?? null;
  }

  /** Run `job` once the merged meshes exist, at the end of `finish`: for what has to point at them. */
  whenBuilt(job: () => void): void {
    this.jobs.push(job);
  }

  /** Hand over a breakable part of the batch: it is forgotten, and put back if broken, when the batch is disposed. */
  keep(name: string, at: { x: number; z: number }, handle: BreakableHandle): void {
    this.fragile.push({ name, x: at.x, z: at.z, handle });
  }

  /** Create the meshes. Call once, after everything was added. */
  finish(materials: PlaceMaterials): void {
    const make = (role: BatchRole, sculpt: Sculpt, material: THREE.Material, cast: boolean, receive: boolean): void => {
      if (sculpt.empty) return;
      const geometry = sculpt.build();
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = `static-${role}`;
      mesh.castShadow = cast;
      mesh.receiveShadow = receive;
      this.geometries.push(geometry);
      this.meshes.set(role, mesh);
      this.group.add(mesh);
    };
    make('solid', this.solid, materials.paint, true, true);
    make('flat', this.flat, materials.decal, false, true);
    make('glow', this.glow, materials.glow, false, false);
    make('additive', this.additive, materials.additive, false, false);
    for (const job of this.jobs) job();
    this.jobs.length = 0;
  }

  dispose(): void {
    // First, while the colliders and the meshes still exist: what lies broken is put back.
    for (const { handle } of this.fragile) handle.remove();
    this.fragile.length = 0;
    this.meshes.clear();
    for (const collider of this.colliders) this.ctx.physics.removeStatic(collider);
    for (const object of this.owners) disposeProp(object);
    for (const node of this.kept) node.removeFromParent();
    for (const geometry of this.geometries) geometry.dispose();
    this.colliders.length = this.kept.length = this.owners.length = this.geometries.length = 0;
  }
}
