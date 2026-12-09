/**
 * Shared by the scatter modules: the seeded generator, the ground a layer is laid out on, the
 * "where may I put this" queries (zone discs, roads, craters, bare strips, already claimed
 * ground) and a small geometry merger for the one-off props built here, in the same idiom as
 * the kit's.
 */
import * as THREE from 'three';
import { WORLDS, type ClearStrip, type ZoneDef } from '../../config';
import { roadPaths, type RoadPath } from '../roads';
import { createRandom, type Random } from '../terrain/noise';
import type { GameContext, TerrainApi, WorldId } from '../../types';

export const TAU = Math.PI * 2;
export const HALF_PI = Math.PI / 2;

/** Nothing of the scatter may come closer than this to a zone disc: the zones own their discs. */
export const ZONE_MARGIN = 2;

export { createRandom, type Random };

/** Uniform value in [min, max). */
export function range(random: Random, min: number, max: number): number {
  return min + (max - min) * random();
}

/* ----------------------------------------------------------------- ground */

/**
 * The ground one layer of scatter is laid out on: a world's extent, its places and roads, its
 * craters and what must stay bare. Everything is in scene coordinates, so a world that is not
 * centred on the origin needs nothing else.
 */
export interface Ground {
  world: WorldId;
  /** Centre [x, z] and the drivable radius round it. */
  center: readonly [number, number];
  radius: number;
  zones: readonly ZoneDef[];
  paths: readonly RoadPath[];
  craters: readonly { readonly x: number; readonly z: number; readonly radius: number }[];
  /**
   * Strips nothing may stand on: no lamp, sign, marker or rock (see ClearStrip in config).
   * Each is everything within `halfWidth` of the line from `from` to `to`, so a strip of no
   * length is a circle.
   */
  clear: readonly ClearStrip[];
}

/**
 * Nothing stands this close to the spot where a world's rocket sets its passengers down (the
 * spawn of its port): they arrive looking about them, with the camera coming down behind.
 */
export const ARRIVAL_BERTH = 20;

/** A world's ground as config and the terrain describe it, with the arrival berth of its port kept bare. */
export function groundOf(ctx: GameContext, world: WorldId = 'moon'): Ground {
  const def = WORLDS[world];
  const clear = [...def.clear];
  const port = def.zones.find((zone) => zone.id === def.port);
  if (port) clear.push({ id: 'arrival', from: [port.spawn.x, port.spawn.z], to: [port.spawn.x, port.spawn.z], halfWidth: ARRIVAL_BERTH });
  return {
    world,
    center: def.center,
    radius: def.radius,
    zones: def.zones,
    paths: roadPaths(world),
    // `terrain.craters` is the moon's own list, as it always was.
    craters: world === 'moon' ? ctx.terrain.craters : ctx.terrain.of(world).craters,
    clear,
  };
}

/* ------------------------------------------------------------------- site */

export interface Claim {
  x: number;
  z: number;
  radius: number;
}

/** Answers "what is at (x, z)" for everything the scatter must keep clear of. */
export interface Site {
  readonly terrain: TerrainApi;
  /** What this site was made for. */
  readonly ground: Ground;
  /** Metres to the edge of the nearest zone disc; negative inside one. */
  zoneGap(x: number, z: number): number;
  /** Metres beyond the painted edge of the nearest road (negative on a road), capped at `limit`. */
  roadGap(x: number, z: number, limit?: number): number;
  /** Distance to the nearest crater centre in crater radii (1 = on its lip); Infinity far from all. */
  craterT(x: number, z: number): number;
  /** Metres between a circle at (x, z) and the nearest claimed circle; negative when they overlap. */
  claimGap(x: number, z: number, radius: number): number;
  /** Reserve a circle of ground (a discovery, an obstacle) so later things keep clear of it. */
  claim(x: number, z: number, radius: number): void;
  /** Height range of the ground under a circle, sampled on a small grid. */
  relief(x: number, z: number, radius: number): { min: number; max: number };
  /** Metres to the nearest strip that must stay bare (`ground.clear`); negative on one, Infinity where there is none. */
  clearGap(x: number, z: number): number;
}

export function createSite(ctx: GameContext, ground: Ground = groundOf(ctx)): Site {
  const terrain = ctx.terrain;
  const claims: Claim[] = [];
  // Bounding boxes let most road tests end after four comparisons.
  const boxes = ground.paths.map((path) => {
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (const [x, z] of path.points) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    return { path, x0, x1, z0, z1 };
  });

  return {
    terrain,
    ground,
    zoneGap(x, z) {
      let nearest = Infinity;
      for (const zone of ground.zones) {
        const gap = Math.hypot(x - zone.center[0], z - zone.center[1]) - zone.radius;
        if (gap < nearest) nearest = gap;
      }
      return nearest;
    },
    roadGap(x, z, limit = 24) {
      let nearest = limit;
      for (const box of boxes) {
        const reach = nearest + box.path.width / 2;
        if (x < box.x0 - reach || x > box.x1 + reach || z < box.z0 - reach || z > box.z1 + reach) continue;
        const gap = distanceToPath(box.path, x, z) - box.path.width / 2;
        if (gap < nearest) nearest = gap;
      }
      return nearest;
    },
    craterT(x, z) {
      let nearest = Infinity;
      for (const crater of ground.craters) {
        const t = Math.hypot(x - crater.x, z - crater.z) / crater.radius;
        if (t < nearest) nearest = t;
      }
      return nearest;
    },
    claimGap(x, z, radius) {
      let nearest = Infinity;
      for (const claim of claims) {
        const gap = Math.hypot(x - claim.x, z - claim.z) - claim.radius - radius;
        if (gap < nearest) nearest = gap;
      }
      return nearest;
    },
    claim(x, z, radius) {
      claims.push({ x, z, radius });
    },
    relief(x, z, radius) {
      let min = Infinity;
      let max = -Infinity;
      for (let i = -2; i <= 2; i++) {
        for (let j = -2; j <= 2; j++) {
          const h = terrain.heightAt(x + (i / 2) * radius, z + (j / 2) * radius);
          if (h < min) min = h;
          if (h > max) max = h;
        }
      }
      return { min, max };
    },
    clearGap(x, z) {
      let nearest = Infinity;
      for (const strip of ground.clear) {
        const gap = Math.sqrt(distanceSqToSegment(strip.from[0], strip.from[1], strip.to[0], strip.to[1], x, z)) - strip.halfWidth;
        if (gap < nearest) nearest = gap;
      }
      return nearest;
    },
  };
}

function distanceSqToSegment(ax: number, az: number, bx: number, bz: number, x: number, z: number): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lengthSq = abx * abx + abz * abz;
  const t = lengthSq > 0 ? Math.min(1, Math.max(0, ((x - ax) * abx + (z - az) * abz) / lengthSq)) : 0;
  const dx = x - (ax + abx * t);
  const dz = z - (az + abz * t);
  return dx * dx + dz * dz;
}

function distanceToPath(path: RoadPath, x: number, z: number): number {
  let best = Infinity;
  const pts = path.points;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = distanceSqToSegment(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], x, z);
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

/**
 * The most level spot for a footprint of `radius` within `search` metres of (x, z), clear of
 * zones, roads, crater bowls, bare strips and claimed ground; null when there is none.
 */
export function levelSpot(site: Site, x: number, z: number, search: number, radius: number): { x: number; z: number } | null {
  let best: { x: number; z: number } | null = null;
  let bestScore = Infinity;
  for (let dz = -search; dz <= search; dz += 2) {
    for (let dx = -search; dx <= search; dx += 2) {
      const px = x + dx;
      const pz = z + dz;
      if (site.zoneGap(px, pz) < radius + ZONE_MARGIN + 1) continue;
      if (site.roadGap(px, pz) < radius + 4) continue;
      if (site.craterT(px, pz) < 1.9) continue;
      if (site.claimGap(px, pz, radius) < 4 || site.clearGap(px, pz) < radius) continue;
      const { min, max } = site.relief(px, pz, radius);
      // Level first, near the requested point second.
      const score = max - min + Math.hypot(dx, dz) * 0.012;
      if (score < bestScore) {
        bestScore = score;
        best = { x: px, z: pz };
      }
    }
  }
  return best;
}

/* -------------------------------------------------------------- transforms */

const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _n = new THREE.Vector3();
const _basis = new THREE.Matrix4();

/**
 * Orientation of something lying on the ground at (x, z): its +Y along the surface normal
 * and its -Z (front) as close as possible to `heading`. `follow` 0 … 1 blends upright to normal.
 */
export function groundQuaternion(terrain: TerrainApi, x: number, z: number, heading: number, target: THREE.Quaternion, follow = 1): THREE.Quaternion {
  terrain.normalAt(x, z, _n);
  _y.set(_n.x * follow, 1 - follow + _n.y * follow, _n.z * follow).normalize();
  // Local +Z is the back of a prop that faces forward(heading) = (-sin, 0, -cos).
  _z.set(Math.sin(heading), 0, Math.cos(heading));
  _x.crossVectors(_y, _z).normalize();
  _z.crossVectors(_x, _y);
  return target.setFromRotationMatrix(_basis.makeBasis(_x, _y, _z));
}

/* ------------------------------------------------------------------ mold */

type V3 = readonly [number, number, number];

/** Transform of one part: position, XYZ euler (or quaternion), scale. Same shape as the kit's. */
export interface Xf {
  p?: V3;
  r?: V3;
  q?: THREE.Quaternion;
  s?: V3 | number;
}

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

/**
 * Merges many small parts into ONE vertex-coloured geometry (one draw call). Same idiom as the
 * kit's `Sculpt`, plus what the sector batches need: appending one merger to another, marking
 * a draw range, fading colours, and a per-part `gain` (above 1 the colour is HDR, for parts
 * drawn with a glow material).
 */
export class Mold {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly uvs: number[] = [];
  private readonly idx: number[] = [];
  private readonly stack: THREE.Matrix4[] = [new THREE.Matrix4()];

  get empty(): boolean {
    return this.idx.length === 0;
  }

  /** Number of indices so far: a draw range that ends here draws everything added until now. */
  get mark(): number {
    return this.idx.length;
  }

  /** Add everything in `other` after what is already here. */
  append(other: Mold): this {
    const base = this.pos.length / 3;
    for (const v of other.pos) this.pos.push(v);
    for (const v of other.nor) this.nor.push(v);
    for (const v of other.col) this.col.push(v);
    for (const v of other.uvs) this.uvs.push(v);
    for (const i of other.idx) this.idx.push(base + i);
    return this;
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

  /**
   * `color` null keeps the geometry's own vertex colours, multiplied by `tint` if one is given.
   * The geometry is consumed unless `keep`.
   */
  add(geometry: THREE.BufferGeometry, color: string | null, xf?: Xf, gain = 1, keep = false, tint?: THREE.Color): this {
    _sm.copy(this.stack[this.stack.length - 1]);
    if (xf) _sm.multiply(matrixOf(xf));
    _sn.getNormalMatrix(_sm);
    const reverse = _sm.determinant() < 0;
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const uv = geometry.getAttribute('uv');
    const own = color === null ? geometry.getAttribute('color') : undefined;
    if (color !== null) _sc.set(color);
    else _sc.set('#ffffff');
    const base = this.pos.length / 3;
    const gainR = tint ? tint.r * gain : gain;
    const gainG = tint ? tint.g * gain : gain;
    const gainB = tint ? tint.b * gain : gain;
    for (let i = 0; i < position.count; i++) {
      _sv.fromBufferAttribute(position, i).applyMatrix4(_sm);
      this.pos.push(_sv.x, _sv.y, _sv.z);
      if (normal) _sv.fromBufferAttribute(normal, i).applyMatrix3(_sn).normalize();
      else _sv.set(0, 1, 0);
      this.nor.push(_sv.x, _sv.y, _sv.z);
      if (own) this.col.push(own.getX(i) * gainR, own.getY(i) * gainG, own.getZ(i) * gainB);
      else this.col.push(_sc.r * gain, _sc.g * gain, _sc.b * gain);
      if (uv) this.uvs.push(uv.getX(i), uv.getY(i));
      else this.uvs.push(0, 0);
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

  /** Upright cylinder / frustum. Facets (not edges) face ±Z. */
  cyl(rTop: number, rBottom: number, h: number, sides: number, color: string, xf?: Xf, gain = 1, open = false): this {
    return this.add(new THREE.CylinderGeometry(rTop, rBottom, h, sides, 1, open, Math.PI / sides), color, xf, gain);
  }

  /** Surface of revolution about +Y from [radius, y] points running outwards and upwards. */
  lathe(profile: readonly (readonly [number, number])[], sides: number, color: string, xf?: Xf, gain = 1): this {
    const points = profile.map(([r, y]) => new THREE.Vector2(r, y));
    return this.add(new THREE.LatheGeometry(points, sides), color, xf, gain);
  }

  /** Extruded outline: [x, y] points (counter-clockwise), `depth` along Z, centred on Z. */
  prism(outline: readonly (readonly [number, number])[], depth: number, color: string, xf?: Xf, gain = 1): this {
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, steps: 1 });
    geometry.translate(0, 0, -depth / 2);
    return this.add(geometry, color, xf, gain);
  }

  /** A box running from `a` to `b` with cross-section `w` × `d`. */
  beam(a: V3, b: V3, w: number, d: number, color: string, gain = 1): this {
    _a.set(a[0], a[1], a[2]);
    _b.set(b[0], b[1], b[2]);
    const length = _a.distanceTo(_b);
    if (length < 1e-5) return this;
    _c.subVectors(_b, _a).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(UP, _c);
    return this.box(w, length, d, color, { p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], q }, gain);
  }

  /** Single quad, corners counter-clockwise seen from its front. `uv` is [u0, v0, u1, v1] from corner a to corner c. */
  quad(a: V3, b: V3, c: V3, d: V3, color: string, gain = 1, uv?: readonly [number, number, number, number]): this {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...d], 3));
    if (uv) geometry.setAttribute('uv', new THREE.Float32BufferAttribute([uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]], 2));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.computeVertexNormals();
    return this.add(geometry, color, undefined, gain);
  }

  /** Multiply every vertex colour by `f(x, y, z)`: gradients for additive beams. */
  fade(f: (x: number, y: number, z: number) => number): this {
    for (let i = 0; i < this.pos.length; i += 3) {
      const k = f(this.pos[i], this.pos[i + 1], this.pos[i + 2]);
      this.col[i] *= k;
      this.col[i + 1] *= k;
      this.col[i + 2] *= k;
    }
    return this;
  }

  build(withUv = false): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (withUv) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setIndex(this.idx);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  }
}

/* ----------------------------------------------------------- hide and show */

/**
 * A run of triangles in an indexed geometry that can be taken out of the picture and put back
 * without rebuilding anything. Hidden, every index of the run points at one vertex: triangles
 * without area draw nothing, in the shadow pass as well. Only that part of the index buffer is
 * sent to the GPU again.
 */
export class IndexRun {
  private stash: Uint16Array | Uint32Array | null = null;
  private hidden = false;

  constructor(
    private readonly index: THREE.BufferAttribute,
    private readonly start: number,
    private readonly count: number,
  ) {}

  get shown(): boolean {
    return !this.hidden;
  }

  setShown(shown: boolean): void {
    if (shown !== this.hidden) return;
    this.hidden = !shown;
    if (this.count === 0) return;
    const array = this.index.array as Uint16Array | Uint32Array;
    if (shown) {
      if (this.stash) array.set(this.stash, this.start);
    } else {
      // The run never changes while it is shown, so the first copy serves every later hide.
      this.stash ??= array.slice(this.start, this.start + this.count);
      array.fill(array[this.start], this.start, this.start + this.count);
    }
    this.index.addUpdateRange(this.start, this.count);
    this.index.needsUpdate = true;
  }
}

/** The parts of a geometry cut at a height (see `splitAt`). All are indexed and hold only the corners they use. */
export interface Split {
  /** The triangles wholly under the cut, as they were. */
  foot: THREE.BufferGeometry;
  /** Every other triangle, as it was: `foot` and `upper` together are the whole. */
  upper: THREE.BufferGeometry;
  /** The triangles that span the cut, pulled down to it: the torn end left on the foot. */
  stub: THREE.BufferGeometry;
  /** `upper` with what hung below the cut pulled up to it: the part that comes away. */
  top: THREE.BufferGeometry;
}

/**
 * Cut a geometry at a height, as a post snaps: the foot stays, the rest comes away, and both
 * get a torn end where triangles spanned the cut. `cut(x, z)` is the height at a corner; an
 * uneven one tears the edge, and the two ends still match. The source is left alone.
 */
export function splitAt(geometry: THREE.BufferGeometry, cut: (x: number, z: number) => number): Split {
  const position = geometry.getAttribute('position');
  const index = geometry.getIndex();
  const corner = (i: number): number => (index ? index.getX(i) : i);
  const count = index ? index.count : position.count;
  const names = ['position', 'normal', 'color'].filter((name) => geometry.hasAttribute(name));
  const under = (v: number): boolean => position.getY(v) <= cut(position.getX(v), position.getZ(v));

  /** The listed triangles as a geometry of their own; `clamp` pulls corners to the cut from above (-1) or below (1). */
  const part = (triangles: readonly number[], clamp: -1 | 0 | 1): THREE.BufferGeometry => {
    const remap = new Map<number, number>();
    const data = new Map(names.map((name) => [name, [] as number[]]));
    const order: number[] = [];
    for (const first of triangles) {
      for (let k = 0; k < 3; k++) {
        const v = corner(first + k);
        let at = remap.get(v);
        if (at === undefined) {
          at = remap.size;
          remap.set(v, at);
          for (const name of names) {
            const attribute = geometry.getAttribute(name);
            const out = data.get(name) as number[];
            for (let c = 0; c < attribute.itemSize; c++) out.push(attribute.getComponent(v, c));
            if (name === 'position' && clamp !== 0) {
              const level = cut(position.getX(v), position.getZ(v));
              const y = out[out.length - 2];
              out[out.length - 2] = clamp < 0 ? Math.min(y, level) : Math.max(y, level);
            }
          }
        }
        order.push(at);
      }
    }
    const out = new THREE.BufferGeometry();
    for (const name of names) out.setAttribute(name, new THREE.Float32BufferAttribute(data.get(name) as number[], geometry.getAttribute(name).itemSize));
    out.setIndex(order);
    return out;
  };

  const below: number[] = [];
  const spanning: number[] = [];
  const rest: number[] = [];
  for (let i = 0; i + 2 < count; i += 3) {
    const low = (under(corner(i)) ? 1 : 0) + (under(corner(i + 1)) ? 1 : 0) + (under(corner(i + 2)) ? 1 : 0);
    if (low === 3) below.push(i);
    else {
      rest.push(i);
      if (low > 0) spanning.push(i);
    }
  }
  return { foot: part(below, 0), upper: part(rest, 0), stub: part(spanning, -1), top: part(rest, 1) };
}

/* -------------------------------------------------------------- resources */

/** Collects everything a module creates so `dispose` can hand it all back in one go. */
export class Bin {
  private readonly disposables: { dispose(): void }[] = [];
  private readonly objects: THREE.Object3D[] = [];

  /** Geometry, material or texture to dispose of. Returns it for chaining. */
  own<T extends { dispose(): void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  /** Object to detach from the scene. */
  hold<T extends THREE.Object3D>(object: T): T {
    this.objects.push(object);
    return object;
  }

  dispose(): void {
    for (const object of this.objects) object.removeFromParent();
    for (const item of this.disposables) item.dispose();
    this.objects.length = this.disposables.length = 0;
  }
}

/** The meshes directly under a kit prop, in the order the kit added them. */
export function meshesOf(object: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  for (const child of object.children) if ((child as THREE.Mesh).isMesh) out.push(child as THREE.Mesh);
  return out;
}

/** Instanced mesh that neither owns its geometry nor casts shadows unless asked to. */
export function instanced(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  count: number,
  opts: { cast?: boolean; receive?: boolean; name?: string } = {},
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, count));
  mesh.count = count;
  mesh.castShadow = opts.cast ?? false;
  mesh.receiveShadow = opts.receive ?? false;
  if (opts.name) mesh.name = opts.name;
  return mesh;
}

const _hdr = new THREE.Color();

/**
 * Gain that makes the brightest channel of `color` equal `peak`. Above 1 a self-lit part is HDR
 * and blooms; setting the peak (not one gain for all) keeps every hue as saturated as the next
 * instead of washing the strong ones out to white.
 */
export function hdrGain(color: string, peak: number): number {
  _hdr.set(color);
  return peak / Math.max(_hdr.r, _hdr.g, _hdr.b, 1e-3);
}
